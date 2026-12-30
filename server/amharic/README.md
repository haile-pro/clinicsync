# Amharic waiting-room prompts

The worker speaks the ticket prefix and each printed digit separately, then plays a whole room instruction. The ticket stays recognizable when the first digit is zero and when two digits repeat.

| File                                | Speech                                                      |
| ----------------------------------- | ----------------------------------------------------------- |
| `ticket.wav`                        | ተራ ቁጥር ኤ                                                    |
| `digit-0.wav` through `digit-9.wav` | ዜሮ · አንድ · ሁለት · ሶስት · አራት · አምስት · ስድስት · ሰባት · ስምንት · ዘጠኝ |
| `room1.wav`                         | አሁን እባክዎ ወደ ክፍል ቁጥር አንድ ይሂዱ።                                |
| `room2.wav`                         | አሁን እባክዎ ወደ ክፍል ቁጥር ሁለት ይሂዱ።                                |
| `room3.wav`                         | አሁን እባክዎ ወደ ክፍል ቁጥር ሶስት ይሂዱ።                                |
| `room4.wav`                         | አሁን እባክዎ ወደ ክፍል ቁጥር አራት ይሂዱ።                                |

## Source and use

The demo uses synthetic speech from Meta's [MMS Amharic checkpoint](https://huggingface.co/facebook/mms-tts-amh), converted to [ONNX by hadamard-2](https://huggingface.co/hadamard-2/mms-tts-amh-onnx/tree/99a12b073f21bcf3872d16ef597bd8bb2ecf5e20). The model is licensed under [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/). Keep this voice pack for noncommercial demonstrations. The source package contains the processed short prompts. The model weights and inference engine are unnecessary for playback.

## Use a private recording

Place the 15 WAV files in `.voice/amharic/` under the project root and restart the local server. The recording script is in [recording-script.txt](recording-script.txt). Keep the original takes outside the project. Git and Docker ignore the local pack. The build copies only the demo prompts.

The worker loads the private set only for loopback hosts. A missing or malformed file causes the entire set to fall back to the demo voice. Anyone who can reach the running server can hear its ticket announcements, so keep the local port private and avoid forwarding it. To return to the demo voice, move the pack out of `.voice/amharic/` and restart.

## Replace or verify the voice

For a different speaker, replace the 15 files using the same speaker and microphone position throughout. Use recordings with permission for the intended use. Export 16 kHz mono signed 16-bit little-endian PCM WAV with a standard 44-byte header and no metadata. Leave a short margin around quiet consonants. The worker adds the pauses between prompts.

Run `npm test`, `npm run build`, then restart the server. Play several calls at normal room volume. For example, use [A-009 to Room 4](http://127.0.0.1:4180/api/voice/am/9/room4), [A-028 to Room 1](http://127.0.0.1:4180/api/voice/am/28/room1), [A-361 to Room 2](http://127.0.0.1:4180/api/voice/am/361/room2) and [A-754 to Room 3](http://127.0.0.1:4180/api/voice/am/754/room3). Ask a fluent listener facing away from the screen to repeat the ticket and destination. Check repeated digits and the distinction between the ticket and room. Automated checks cover audio structure and sequence. They cannot establish pronunciation or listener comprehension.
