# hillside

A grassy hill in the wind. Drag through the grass to push it.

It is drawn live on your graphics card: about 200,000 blades of grass, each one bending with the gusts and springing back. The sound is made in code too, and it follows the same wind you see. There are no photos, videos, 3D models or audio files behind it.

**[Open it in your browser](https://isaiahbjork.github.io/hillside/)**, with headphones if you have them.

![A gust pressing the grass flat on a hillside with pink flowers](still.jpg)

## Run it

Download the folder and open `index.html`. There is nothing to install or build. You need a browser with WebGL 2.

## Things to do

- **Move** through the grass to push it. On a phone, drag.
- **Click** once to turn the sound on.
- **Wait** for a big gust. Most stay up the hill, and every so often one reaches the flowers in front of you.

## Make it yours

| File | What is in it |
| --- | --- |
| `shaders.js` | The wind, how the grass bends, and all the light and colour. Start with `gust2` |
| `field.js` | The camera, where the grass and flowers are planted, and your hand |
| `wind.js` | The sound: gusts that pass from left to right, wind in each ear, and the swish of your hand |

If your computer can't keep up, the page lowers its own resolution until it can.

## Credits

Made by [Isaiah Bjork](https://x.com/isaiah_bjork) with Claude Opus 5.6. The scene is a recreation of [a video by greenthingsx](https://x.com/greenthingsx/status/2135344601015656575). Nothing from the video itself is in this repo.

The code is MIT, so use it however you like.
