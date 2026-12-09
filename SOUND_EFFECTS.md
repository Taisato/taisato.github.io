# First Touch audio

## Sound effects to provide

The next recordings would give the steel obstacles their own everyday impact sounds and make a ball landing on grass audible. The cardboard tap, cardboard tear and metal pipe easter egg are already in the game.

| Priority | Recording | Takes to send |
| --- | --- | --- |
| 1 | Yellow steel mannequin and hurdle contacts | A boot tapping hollow tubing, a firm boot knock and an inflated ball striking the tube. Let the short metallic ring die naturally. |
| 2 | Metal bending and breaking | One short stressed creak and one sharp weld snap with a brief rattle. Separate files let an obstacle bend without sounding broken. |
| 3 | Obstacles falling on turf | A steel frame tipping onto short grass and settling. Also capture the much lighter slap of a cardboard cutout falling. |
| 4 | Ball bouncing on grass | A soft drop and a firm bounce of an inflated football on short turf. Capture the first bounce cleanly on each take. |
| 5 | Keeper’s gloves | A cushioned two-handed catch and a sharper open-hand parry. Both currently use the keeper body-hit recording. |
| 6 | Boots and keeper movement on grass | Short walking and running footfalls, a planted boot scuff, and a heavier landing after a keeper dive. Two or three footfall variations are enough to start. |
| 7 | Net strain and tear | A gentle boot brushing the mesh and one short, sharp cord tear. These would distinguish dragging or breaking the net from the three ordinary net strikes. |

For a later interface pass, a quiet ability-selection click and two related tones for a lost chance and the end of a run would help players hear those outcomes in the headset.

Dry mono WAV at 48 kHz is ideal for these positional effects. Keep one event per file, with a clean start and its natural decay. Sending a soft and a hard take is more valuable than making several louder copies of one hit. These are recording requests for future integration.

## Current audio

The positional sound recordings are mapped in `assets/audio/manifest.json`.

The score counter uses a quiet metallic tick from the goal-frame recording. Each tick has a centred attack and a short, damped stereo echo. Successive ticks in a multi-point award rise in pitch.

Hits on the cardboard player use the recorded tap. Punching through the sheet plays the recorded tear. A direct strike on a steel training obstacle, metal seat or metal stand frame has a 10% chance to play the falling pipe recording. Other strikes use the usual metal bar sound, with a lower pitch when metal bends or breaks. Loose fragments settling use a quiet ordinary impact. Goalposts and the crossbar use their usual light and hard frame recordings.

Plastic seats and wooden fixtures use their own recordings at the point of impact. An ordinary tap plays the initial knock. Cracking or breaking a seat plays the full take, including its natural decay.

Each ability earned at a high-score milestone plays a four-note chime when its banner appears. A narrow speaker tone and gentle saturation give it the muffled sound of a stadium intercom.

## Installed files

Every destination below is inside **`assets/audio/`**.

| Original recording | Installed filename | Plays for |
| --- | --- | --- |
| `light punt.mp3` | `ball_touch_soft_01.mp3` | Gentle boot contact and small touches |
| `medium kick.mp3` | `ball_kick_medium_01.mp3` | Ordinary passes and medium contacts |
| `solid shot.mp3` | `ball_kick_strong_01.mp3` | Strong kicks, first alternating variant |
| `solid shot 2.mp3` | `ball_kick_strong_02.mp3` | Strong kicks, second alternating variant |
| `hard shot.mp3` | `ball_kick_hard_01.mp3` | The strongest contacts and power shots |
| `slow woodwork.mp3` | `goal_frame_soft_01.mp3` | Light post / crossbar impact |
| `woodwork.mp3` | `goal_frame_hard_01.mp3` | Strong post / crossbar impact |
| `net.mp3` | `goal_net_01.mp3` | Net contact, variant 1 |
| `net 2.mp3` | `goal_net_02.mp3` | Net contact, variant 2 |
| `net 3.mp3` | `goal_net_03.mp3` | Net contact, variant 3 |
| `Goalkeeper being hit.mp3` | `keeper_hit_01.mp3` | Ball saves and player body collisions with the keeper |
| `roll.mp3` | `ball_roll_grass_loop.mp3` | Continuous rolling while the ball moves on the ground |
| `Whistle.mp3` | `whistle_start_01.mp3` | Once when a player-requested restart or mode change becomes ready |
| `normal wind.mp3` | `wind_normal.mp3` | Default continuous wind ambience |
| `Heavy wind.mp3` | `wind_heavy.mp3` | Heavy wind in 3 Touch or Freeroam |
| `cardboard tap.mp3` | `cardboard_thump.wav` | Boot or ball hitting the cardboard player |
| `cardboard tear.mp3` | `cardboard_tear.wav` | A hit tearing the cardboard |
| `metal pipe falling.mp3` | `metal_pipe_falling.wav` | Rare alternate hit on metal training obstacles and stands |
| `plastic 1.mp3` | `plastic_impact.mp3` | Plastic seat and fixture impacts |
| `wood.mp3` | `wood_impact.mp3` | Wooden bench and fixture impacts |
| `startup long.mp3` | `startup-long.mp3` | First VR entry and first entry after a progress reset |
| `Startup quick.mp3` | `startup-quick.mp3` | Subsequent VR entries |

## Playback behavior

The stereo startup cue begins on the first visible, tracked headset frame. The long recording hands off from the OS console to the pitch at 6.10 seconds. The quick and long recordings fade out over their final 0.65 and 0.95 seconds respectively.

- Small, medium, strong and hard contacts use different recordings. The two strong-shot clips alternate. Sound selection uses the actual normal contact speed, independently of the ball's physics.
- Direct boot kicks to the keeper use the same recordings and volume curve as ball kicks. Gentler impacts raise the pitch and faster impacts lower it, with up to three semitones up or four down.
- Very slow boot contacts fade smoothly toward silence. Contacts at 1.5 m/s and above retain their previous sound levels.
- Light and hard frame hits use their own recordings. All three net recordings cycle without immediate repetition; touching the net with a boot is quieter.
- Physical sounds come from their world positions and follow the player's head direction and distance. The starting whistle stays centred and keeps its stereo recording.
- Wind uses the supplied stereo recordings. The normal mix uses gain 0.0448 and full Heavy uses 0.048. In 3 Touch, Heavy enters close to Normal’s perceived level, then builds to its full mix. Both recordings are available at their original mix levels in Freeroam. The ball follows the swells in the recording. The loops continue through ball resets and chance changes.
- Leading low-level padding is removed from decoded impact samples, preserving 4 ms before the detected onset. The MP3 files themselves are unchanged.
- Rolling uses a crossfaded middle section of `roll.mp3`, avoiding its initial thump. Its level is 24.4 dB below the original mix, making it a faint close-range detail. One loop follows the ball, with volume and rate adjusted smoothly. Airborne motion, stopping, respawning with A in VR (B on the keyboard), calibration and interrupted play stop it.
- Opening the menu gradually slows ongoing and newly triggered game sounds with the world to 0.25× speed over 0.6 seconds. Existing sources, including the rolling loop, keep their playback position. Recordings last four times as long at quarter speed, with lower pitch. Closing the menu gradually restores the normal rate. Original sound variation and the quiet rolling mix are retained.
- The VR boot sequence leads directly into the opening run. The whistle plays when the player restarts or changes mode, once calibration is complete and the trigger is released.
- Recordings are fetched once during startup. They are decoded before play when offline audio decoding is available; the compatibility path decodes once when audio is unlocked. No fetch or decoding happens in contact handlers or the frame loop.
- Ball, keeper and training-obstacle impacts have quiet fallback sounds if a recording fails to load. Wooden and plastic fixtures use the supplied recordings exclusively. The football simulation can start with missing audio.

## Where files go

Upload the entire ZIP contents beside `index.html`, preserving folders. The audio manifest and sound effects are in `assets/audio/`. Playback and mixing are in `src/audio.js`. Game events and startup connect it through `src/app.js` and `src/main.js`.

Keep the exact installed filenames, including case. To replace a recording, put the new audio at the same path in the same format and reload. The `gain` field in `assets/audio/manifest.json` controls that recording’s relative level. To change its filename, update the matching `file` field while retaining its `id`. If a rolling or wind recording changes, check its loop points too.

If a wind recording or its loop points change, update its loudness measurements in `src/audio/wind-envelope.js`. The table samples the finished stereo loop every eighth of a second and keeps its gusts in sync with the ball.
