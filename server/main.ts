import 'reflect-metadata';
import {
  BadRequestException,
  ConflictException,
  ServiceUnavailableException,
  Body,
  Controller,
  Get,
  Header,
  Inject,
  Module,
  Post,
  Res,
  Param,
  StreamableFile,
  Sse,
  type MessageEvent,
} from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { Subject, interval, map, merge, defer, finalize, type Observable } from 'rxjs';
import type { Request, Response, NextFunction } from 'express';
import type { Operation } from '../shared/performance';
import { Monitor } from './performance';
import { Voice } from './voice';
import type { Room } from '../shared/display';
import { command } from '../shared/queue';
import { openDatabase } from './database';
import { Queue, QueueConflict } from './queue';

@Controller('api')
class QueueController {
  private changes = new Subject<MessageEvent>();
  constructor(
    @Inject(Queue) private readonly queue: Queue,
    @Inject(Monitor) private readonly monitor: Monitor,
    @Inject(Voice) private readonly voice: Voice,
  ) {}
  @Get('voice/:locale/:number/:room')
  @Header('Cache-Control', 'no-store')
  async voiceFile(@Param() args: { locale: string; number: string; room: string }) {
    const { locale, number, room } = args;
    if (
      (locale !== 'am' && locale !== 'en') ||
      !/^room[1-4]$/.test(room) ||
      !/^[1-9][0-9]{0,9}$/.test(number) ||
      Number(number) > 2147483647
    )
      throw new BadRequestException('Unknown call.');
    const bytes = await this.voice.render(
      { number: Number(number), room: room as Room, revision: 0 },
      locale,
    );
    return new StreamableFile(bytes, { type: 'audio/wav', length: bytes.length });
  }
  @Get('ready')
  async ready() {
    try {
      await this.queue.db.transaction((tx) => tx.rows('SELECT revision FROM clinic_queue WHERE id=1'));
      return { ready: true };
    } catch {
      throw new ServiceUnavailableException('Queue unavailable.');
    }
  }

  @Get('queue')
  @Header('Cache-Control', 'no-store')
  snapshot() {
    return this.queue.read();
  }

  @Get('display')
  @Header('Cache-Control', 'no-store')
  display() {
    return this.queue.board();
  }
  @Get('performance')
  @Header('Cache-Control', 'no-store')
  performance() {
    return this.monitor.report();
  }

  @Post('commands')
  async execute(@Body() body: unknown, @Res({ passthrough: true }) res: Response) {
    const parsed = command.safeParse(body);
    if (!parsed.success) throw new BadRequestException('Invalid visit or command.');
    const receipt = await this.queue.execute(parsed.data).catch((error: unknown) => {
      if (error instanceof QueueConflict) throw new ConflictException(error.message);
      throw error;
    });
    res.locals.replayed = receipt.replayed;
    if (!receipt.replayed) this.changes.next({ data: { revision: receipt.revision } });
    return receipt;
  }

  @Sse('changes')
  changesFeed(): Observable<MessageEvent> {
    // The payload is only an invalidation signal. Each client re-reads a consistent snapshot.
    return defer(() => {
      this.monitor.streams++;
      return merge(this.changes, interval(20000).pipe(map(() => ({ data: { heartbeat: true } })))).pipe(
        finalize(() => this.monitor.streams--),
      );
    });
  }
}

@Module({
  controllers: [QueueController],
  providers: [
    Monitor,
    Voice,
    {
      provide: Queue,
      useFactory: async () => {
        const db = await openDatabase(
          process.env.DATABASE_URL,
          process.env.CLINIC_DATA_DIR || resolve('.data'),
        );
        const queue = new Queue(db);
        await queue.init(process.env.SEED_DEMO !== 'false');
        return queue;
      },
    },
  ],
})
class AppModule {}

async function start() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bodyParser: false });
  app.disable('x-powered-by');
  const monitor = app.get(Monitor);
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
      'Permissions-Policy': 'camera=(), geolocation=(), microphone=(self)',
      'Content-Security-Policy':
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self' blob:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
    });
    if (req.path === '/record.html') {
      // Local-only standalone recorder has an embedded script.
      res.set(
        'Content-Security-Policy',
        "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; media-src 'self' blob:; frame-ancestors 'none'; object-src 'none'",
      );
    }
    if (/^\/api(?:\/|$)/i.test(req.path)) res.set('Cache-Control', 'no-store');
    const match = req.path.match(/^\/api\/(queue|commands|display|voice)(?:\/|$)/);
    if (match) {
      const start = performance.now();
      res.once('finish', () =>
        monitor.record(
          match[1] as Operation,
          performance.now() - start,
          res.statusCode,
          res.locals.replayed === true,
        ),
      );
    }
    next();
  });
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.method !== 'POST') return next();
    const origin = req.get('origin');
    const site = req.get('sec-fetch-site');
    if (
      (site && site !== 'same-origin' && site !== 'none') ||
      (origin && origin !== req.protocol + '://' + req.get('host'))
    ) {
      res.status(403).json({ message: 'Use the same clinic origin.' });
      return;
    }
    if (!req.is('application/json')) {
      res.status(415).json({ message: 'Expected a JSON command.' });
      return;
    }
    next();
  });
  app.useBodyParser('json', { limit: '8kb', inflate: false });
  app.use((err: { status?: number }, _req: Request, res: Response, _next: NextFunction) => {
    const code = err.status === 413 || err.status === 415 ? err.status : 400;
    res.status(code).json({ message: 'Invalid command body.' });
  });
  const web = resolve('dist/web');
  if (existsSync(web)) app.useStaticAssets(web, { maxAge: 0 });
  const port = Number(process.env.PORT || 4180);
  const host = process.env.HOST || '127.0.0.1';
  await app.listen(port, host);
  const url = await app.getUrl();
  console.log(`ClinicSync ready at ${url}`);
  process.send?.({ type: 'ready', url });
  const db = app.get(Queue).db;
  let stopping = false;
  async function stop() {
    if (stopping) return;
    stopping = true;
    const server = app.getHttpServer();
    const closed = app.close();
    const deadline = setTimeout(() => server.closeAllConnections(), 5000);
    deadline.unref();
    try {
      await closed;
    } finally {
      clearTimeout(deadline);
      await db.close();
    }
  }
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
}
void start();
