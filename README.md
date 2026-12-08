# The Third Touch

## Play

For GitHub Pages, extract the ZIP directly into the repository's existing publishing folder. Overwrite the matching files. Keep **`index.html`**, **`src/`**, **`styles/`**, **`vendor/`** and **`assets/`** together at that level. Open the published HTTPS URL to play, including on a headset.

Open the page in a WebXR-capable headset browser and select **Open VR**. The browser title loads on its own. Once the browser grants your VR request, the game loads the pitch and starts a **3 Touch** run. **Y** opens the in-headset menu, where you can switch to **Freeroam** or change settings. The game remembers your floor and playing-position calibration.

The first VR entry starts with the **Third Touch OS** console. Halfway through the long startup sound, the three color channels fade into view and converge on the pitch. Later entries use the 3.15-second quick sound and reveal. **Reset progress** brings the console back on your next VR entry. With chromatic aberration off, the pitch fades in without color separation. Leaving VR returns you to the title.

## Menu and slow motion

Press **Y** to open the menu. Opening the menu eases the world from **1× to 0.25× speed over 0.6 seconds**, using the same transition as the chromatic aberration. Closing it eases back to normal. Reversing the transition midway continues from the current speed.

Opening a menu or an ability pick adds a stronger colour fringe to the pitch behind it. The panel, lettering and pointer keep their usual fringe.

The ball, goalkeeper, net simulation and challenge clock all run in slow motion. Physics still uses its normal fixed timestep, gravity and velocity values. Menu selection, camera tracking and controller poses remain responsive. Movement and kicking are disabled while selecting menu options.

Match sound effects slow down with the world. The soundtrack continues at its recorded tempo.

A shot already in flight can score, be saved or go out while the menu is open. The result is counted once. Placement for the next chance waits until the menu closes. Switching away from the app, losing the graphics context or calibrating still suspends gameplay rather than allowing an unseen simulation to continue.

## Settings

Choose **Settings** in the headset menu. Settings opens on **Graphics**, with tabs for **Gameplay**, **Audio** and **Other**. Longer lists scroll while the tabs and **Back** stay in place. Use the left thumbstick or point at a scroll arrow and press the trigger.

To calibrate your floor and playing stance, open **Settings → Gameplay → Calibrate**. On the floor step, press **X** on the left controller to use the headset floor while standing, or touch both controllers to the floor to measure it manually. At the playing-position step, hold the controllers in your normal grip, squeeze both triggers until the bar fills, then release them.

In Freeroam, choose **Settings → Gameplay → Spectator mode** or press **X** on the left controller to fly. Steer with the left stick, squeeze the right trigger to rise and the left trigger to descend. You can pass through scenery. Press **X** again to return to your boots where you started.

| Setting | Options | Default |
| --- | --- | --- |
| Turn speed | 0.25×–4×, in 0.25× steps | 1× |
| HUD height | Lower the score panel by up to two panel heights or raise it by up to four, in half-panel steps | Default |
| VR resolution | 100% (Full), 85%, 70%, 50% | 100% (Full) |
| Chromatic aberration | On / Off | On |
| Noise | On / Off | On |
| Graphic violence toggle | On / Off | On |
| Shot Trace | On / Off | Off |
| Music volume | 0%–100% in steps of 10% | 70% |
| Wind strength (Freeroam) | 0%–100% in steps of 10% | 0% |
| Wind sound (Freeroam) | Normal / Heavy | Normal |
| Sky (Freeroam) | Blue, Amber, Violet, Jade, Crimson, Turquoise, Gold, Indigo, Rose, Lime | Blue |
| Surroundings (Freeroam) | Open pitch, Woodland, Forest outpost, Pine ground, Twin stands, Pavilion ground, Corner stand, Grandstand | Open pitch |

**Graphics → VR resolution** applies immediately, including during a run. On Quest 3, Full requests an eye buffer large enough to cover the panel in both dimensions while preserving the browser’s eye aspect ratio. A 1680 × 1760 recommendation gives a target of approximately 2108 × 2208 per eye. A larger native size reported by the browser takes priority. If the browser limits its output, the game renders at the higher scene resolution and scales it to the granted buffer. Graphics shows the measured scene dimensions and adds an **XR output** line when those sizes differ. At 70%, the scene uses 70% of the full width and height. The browser saves your preferences when local storage is available.

**Gameplay → Turn speed** affects turning with the right stick. The default is **1×**. Shot Trace is also under Gameplay.

**Gameplay → HUD height** moves the touches, goals and lives panel in both 3 Touch and the Freeroam Ability demo. The default now sits at the former **−2** position. Choose **+2** for the former default. Your selection carries over between modes and play sessions.

The two effects are independent. Disabling aberration removes world colour separation, motion-based separation, and the fringe on the HUD, menus and calibration panels. Disabling noise removes animated grain, including behind the menu. Re-enabling either restores its original strength. Menu slow motion works with either effect disabled.

**Back** returns to the main menu while the world remains in slow motion. **Resume** returns to play. Preferences survive restarting a run or changing modes.

Open **Settings → Other → Credits** for the game and sound attribution and special thanks.

**Settings → Other** also contains **Unlock trees and music** and **Reset progress**. Unlock trees and music opens every skill tree and all eight songs. The three milestone rares still require a personal best of 25, 50 and 75 goals respectively. Your selected deck and banked goals stay as they are. Reset progress clears your high score, unlocks, deck selections, banked goals, permanent upgrades and Freeroam loadout, then restarts an active 3 Touch run. Both actions ask for confirmation. Your settings and calibration survive a progress reset.

In 3 Touch, listen to the wind when lining up a shot. The crosswind grows over the run. A gust can carry a long, lofted ball sideways, while a low drive stays closer to its original line. The goalkeeper judges the flight in the same wind.

In Freeroam, open **Settings → Audio** to choose the wind strength and either stereo recording. At 0% you can hear the wind and practise a calm shot. Higher settings let you practise in gusts. Both preferences are saved. Wind audio continues through new chances and follows menu slow motion.

In Freeroam, **Settings → Graphics → Sky** changes the sky and its lighting. Use **Surroundings** on the same screen to choose the ground. Both controls take effect immediately, and each choice is saved for your next visit.

To explore Woodland, use the fence opening behind the goal near the dugout. Pine ground and Forest outpost have an open service gate to the right of the goal. You can follow the bank or take the ball outside with you. Press **A** to recall it on your side of the fence. Changing grounds while out among the trees brings you back to the pitch apron.

Turn on **Shot Trace** to see the path the ball takes after each strike for up to 2.5 seconds. The setting applies in both Freeroam and 3 Touch.

## Modes

Devious Fellow composed and produced the eight-track soundtrack. Chaft, Mellowdy and Singularity have equal chances in the regular run rotation. Open the pause menu to see the current track. A song playing in 3 Touch keeps its place when you switch to Freeroam.

In **Settings → Audio → Soundtrack**, select a song you've heard to play it. It keeps playing when you close the menu. **Autoplay** shuffles your unlocked songs, playing each once before reshuffling. With one unlocked song, it repeats that song. Switch Autoplay off to finish the current song, or select **Stop** to return to the run soundtrack immediately. **Unlock trees and music** opens the entire album. The finale and credits retain their own music. Autoplay resumes afterward if it was enabled.

Reaching 100 goals completes the base game. After the first victory credits, you can continue the same run. **Settings → Other → Reset progress** clears your listening history and resets the soundtrack's opening and ending.

**Freeroam** starts you on the lit attacking half, facing the goalkeeper. Behind you, the turf and its markings fade into the sky's horizon colour over the final 28 metres before halfway. When the ball disappears there, it returns to playable turf. With Ability demo active, crossing that boundary counts as an out. To spawn a new ball yourself, press **A** on the right controller.

Open **Settings → Gameplay → Obstacles** beside **Abilities** to place a **Cardboard player**, **Yellow steel mannequin**, or **Low hurdle** on open turf in front of you. You can place up to six, including obstacles selected before entering the pitch. Damage stays when you respawn the ball. Choose **Clear obstacles** to remove the setup.

As you carry the ball toward goal, the keeper steps out to narrow the angle and covers the near post on angled approaches. If you back off or push a touch beyond your reach, he can step across the six-yard box to collect the loose ball with both gloves. He can also collect an unattended ball that rolls across him or settles near his line. At close range he can plant and spread his arms and legs as your foot swings toward the ball. Once he commits, you have a moment to take the ball around him. More capable keepers close faster and can hold faster shots. In Freeroam he brings a catch to his chest, then sends it back toward you.

A direct kick, a fast body collision or a hard shot to the torso or head can knock him down. The fall follows the direction and point of contact. The keeper gets back to his feet and repositions for the next play.

A firm, square shot from close range can leave a small, faint bruise without upgrades. A harder strike can leave a larger, stronger mark. Shots from farther away or at an angle need more impact speed. Direct boot kicks can also leave either kind of bruise. An exceptionally forceful swing can take out a small piece. Light contact leaves the skin untouched. Solid bruises slightly slow the keeper's response, and a keeper with a piece missing from one leg favours that leg when he walks.

Faster glancing shots can leave streaks. At 70 m/s or above, a direct ball hit can detach the head, an arm or a leg, or open a hole through the torso. A ball that fits through the opening keeps travelling. Loose arms and legs bend at the joints and can be moved again with either boot or the ball, even after they settle.

In Freeroam, spawning a ball lets the keeper finish his movement or get back up. He keeps any bruises and smaller wounds. A fresh keeper takes his place if he has lost a body part or has an open torso wound. In 3 Touch, every new chance restores him, including a same-spot retry. Blood stains stay on the pitch between chances and clear when you lose your last life, restart or leave.

**3 TOUCH** starts each chance with a stationary ball and the player facing the guarded goal. You have three touches and three lives. Opening chances are central, 11–15 metres from the goal line. Scoring gradually introduces longer approaches, tighter angles and a more capable keeper. At 15 goals, starts average about 20.7 metres from the goal line, roughly 4.2 metres outside the penalty area. Starting depth remains bounded at 27 metres.

Knocking the keeper down with a direct boot hit counts as a foul for that run. The first is silent. The second brings a warning, the third a yellow card and whistle, and the fourth a final warning. Play continues through all four. The fifth brings a red card and whistle, ends the run, and banks the goals already scored.

From 10 through 20 goals, each new score has a 50% chance of putting training obstacles on the pitch. The chance then rises steadily to 90% at 50 goals and stays there. Most obstacles stand square to the pitch, with some turned toward the shooter. A firm drive can punch through a cardboard player. Steel mannequins and low hurdles can tip, bend, or break at the welds. A retry preserves the field, including an empty pitch, fallen equipment, and openings torn by earlier shots.

Both boots and shins follow the visible cutout and rails as you kick. You can put a toe through a gap, clip a tube with your heel, or drag a fallen panel with your sole. In VR, the controller for the striking foot gives a short tap for cardboard and a firmer pulse for steel. An ordinary boot strike can rock or move the steel mannequin. Its intact welds take a much harder, square impact to break.

- Score to regain one life, up to your current life limit, and move to a new chance. You can keep walking, sprinting, and turning while a goal or miss is shown.
- Each goal on the 3 Touch counter adds 0.25% shot power and curve for the rest of that run. A four-goal finish adds 1% to both. At 100 goals the bonus reaches 25%, and it keeps growing in endless play. The next run starts with your permanent stats.
- The goal counter sits in the middle of the HUD bar and rolls through every point in a goal award. Each number clicks into place, with a rising pitch on multi-point goals. The Freeroam Ability demo uses the same counter.
- Lose one life when the ball goes out, the keeper secures it, or the final shot fails. A ball that disappears into the unlit half near halfway is out, on the ground or in the air.
- The final allowed touch gets time to complete its shot. The next distinct touch loses the chance.
- By default, contacts less than 0.5 seconds apart count as one continuous sequence across both feet. Every contact still affects the ball normally.
- A catch ends the chance. A parry stays in play, so you can follow it up if you have touches left.
- You can take as long as you like to line up a shot while you have touches left.
- At zero lives, the run recap shows the tries per level, ranges skipped by bonus goals, and each ability you picked. The mechanical counter ticks through your final score. Choose **Next run** or **Main menu**. You can also choose **End run** in the menu to bank your score and open the recap early. Right-controller **A** also restarts a finished VR run. Free-ball respawn is disabled during a live challenge.

Use the menu to switch modes, restart or recalibrate. Recalibration preserves the current chance, ball, touches and lives. New chances refresh both legs before rendering their new position and clear old contact histories.

### Abilities

Open **Progression** from the headset menu to build your 3 Touch deck. It holds exactly **10 trees and 3 rares**. Each ten-goal personal milestone through 100 unlocks its designated tree. In the **Tree deck** tab, 100 banked goals can also unlock a random tree early. Every still-locked tree has an equal chance. The purchase adds it to your reserve, where you can swap it into the deck. New unlocks are available in Freeroam immediately. Swap a deck member to bring an unlock into your next 3 Touch run. The record saves when the ball scores. Check the 3 Touch mode card or the run-over screen for your best.

When a 3 Touch run ends, its full score goes into your goal balance, including bonus goals. Eight goals earn eight to spend, even below your personal best. Restarting, switching to Freeroam or leaving VR also banks the finished run. Spend goals in **Progression** to add one percentage point of **Curve**, **Shot power** or **Luck**. Each stat starts at 10 goals. Buying Curve raises the next Curve price to 11 goals. Shot power and Luck each stay at 10 until you upgrade them. Your deck and permanent stats are fixed at the start of each run. Progress is local to this browser.

Your first goal earns an ability pick. Further picks come at 10, 20, 30 goals and every ten goals thereafter while a slot is open. Time slows to quarter speed during the draft. Aim at an available card and hold the trigger until it fills. A multi-point goal earns a draft for each milestone it crosses.

Picking Phase I pins that tree in the same slot. Its next phase stays available until you take it. Phase III completes the tree and closes the slot. When all three trees are complete, the run continues with the finished build. A new run resets the slots and effects.

Lilac outlines identify ordinary pinned upgrades. A newly rolled tree has a 5% chance to appear as **Enhanced**, with a violet-to-gold outline. Taking it keeps that tree enhanced through all three phases. A gold outline marks a **Rare**. The first rare or enhanced reveal in a draw plays a shimmer with a short stereo echo.

Each draft with an open slot and an eligible rare starts at a 10% chance to offer one rare. Each point of Luck raises this by one percentage point, reaching 90% at 80 Luck. The starting choices are **1 Life Slot**, **Extra Touch** and **Power Strike**. Three more rares unlock at personal bests of 25, 50 and 75. Each copy of Power Strike adds 25% shot power. Picking a rare leaves its slot open. A rare that grants a once-per-draft action or a multiplier can be equipped once. Other rares stack.

Add the base goal and all qualifying extra goals first. For Volley Boost and Half Volley, apply the larger qualifying bonus once. Then apply each earned multiplier. An ordinary Top Bins III corner earns four goals. An enhanced Top Bins III corner earns nine (one for scoring, two for the upper third, then triple for the corner). The Double Goals rare doubles either total. Top corners are the intersections of the upper third and the outer thirds of the goal. Healing is capped at your current life slots. The goal bonuses from Top Bins II and Clutch Captain II can carry up to four touches when both are enhanced.

Each run mixes the order of its cooler skies. The sky and pitch lighting change every ten goals, after the ability pick or when the next chance begins if the build is complete. The opening pick at one goal leaves the sky as it was. From 50 goals, the colors grow warmer, reaching Crimson at 90. Beyond 100 goals, the skies continue rotating through the warmest colors.

The 10-goal ability pick takes you to a fenced training ground with trees and a timber dugout. The 20-goal pick opens a pine-lined ground with wire fencing and metal bleachers. From the 30-goal pick to the 40-goal pick, you play at a forest outpost with a lit dugout, a utility hut and a red beacon above the trees.

**Starting trees**

| Tree | Phase I | Phase II | Phase III |
| --- | --- | --- | --- |
| First-Time Finish | Score straight from your first touch for +1 goal. | Shoot first time for 15% more shot power. | A first-touch goal banks one retry. Replay a missed chance from the same spot. Holds one. |
| Double From Distance | Score from outside the penalty area to add one goal. | Shoot from outside the penalty area for 15% more shot power. | Score from outside the box at 23 m or more. Bank a retry for an outside shot that goes straight out. |
| Wanna see a right curve? | Amplify the natural sideways bend of every shot by 25%. | Amplify the natural sideways bend of every shot by 50% in total. | Score with a shot that bends even slightly in either direction to add one goal. |
| Grass Cutter | Drive the ball low along the turf for 15% more shot power. | Firm ground shots gain 25% more sideways bend. | Keep shots flatter. Every shot launches with 50% less vertical speed. |
| Volley Boost | Airborne strikes gain 25% shot strength. | Keep the volley bonus for 0.25 s after a bounce. | Score with a volley for +1 goal. Shares this bonus with Half Volley. |
| Woodwork Credit | The first post or bar hit each chance refunds one touch. | Hit the post or bar and go straight out to replay the chance from the same spot. | Score off a post or the crossbar to add one goal. |
| Room Runner | Move 10% faster. The extra run-up can add up to 10% shot speed. | Move 25% faster in total. The extra run-up can add up to 15% shot speed. | Your run-up can now add shot speed beyond the 15% cap. |
| Touch Window | Add 0.5 s to the gap needed to count a new touch. | Gentle touches open a 1.5 s window for your next touch or shot. | Shots gain 10% power for each earlier touch in the same window. |
| Keeper Setback | The keeper plays 5 levels below the current difficulty. | The keeper plays 10 levels below the current difficulty. | The keeper plays 15 levels below the current difficulty. |
| Last Chance | Once per run, a miss on your last life gives a same-spot retry. | Start a chance or retry on your last life with one extra touch. | Your run can use two retries in total. |

**Unlockable trees**

| High score | Tree | Phase I | Phase II | Phase III |
| --- | --- | --- | --- | --- |
| 10 | Instep Specialist | Strike with your instep for 15% more shot power. | Instep volleys gain 10% forward pace. | Score with an instep volley to add one goal. |
| 20 | Left foot maestro | Left-foot strikes gain 25% shot power. | Left-foot shots gain 25% sideways curve. | Score with your left foot to add one goal. |
| 30 | Switch Hitter | Control with one foot, then shoot with the other within 2 s for 15% more forward pace. | That opposite-foot shot gains 25% more sideways bend. | Score with the opposite-foot shot for +1 goal. |
| 40 | Box Raider | Control outside the box, then control inside to refund one touch. Once per chance. | Your first shot after that entry gains 10% forward pace if struck inside the box. | Score with that inside-box shot to add one goal. |
| 50 | Second Ball | Your first shot within 2 s of a keeper parry or a live frame rebound gains 15% forward pace. | You have 4 s to reach the rebound and take that shot. | Score with that follow-up to add one goal. |
| 60 | Far Post | Shoot across goal from at least 4 m off centre for 25% more sideways bend. | That cross-goal shot gains 15% more forward pace. | Put that shot into the far outer third of the goal to add one goal. |
| 70 | Dragshot expert | Drag the ball with one boot, then launch it with the same boot for 25% more speed. | Your dragshots launch 50% faster in total. | Score with a dragshot to add one goal. |
| 80 | Half Volley | Shoot within 0.30 s of a bounce, before another control touch, for 12.5% more power. | You have 0.60 s after the bounce to strike a half-volley. | Score with a half-volley for +1 goal. Shares this bonus with Volley Boost. |
| 90 | Top Bins | Score in the upper third for +1 goal and one extra life. | Find either top corner to start the next chance with an extra touch. | Find either top corner to double the full value of the goal. |
| 100 | Clutch Captain | Score on your last life for +1 goal and one extra life. | Score with the strike that spends your final touch to carry one touch into the next chance. | On your last life, score with your final touch to double the full value of the goal. |

Touch Window counts separate contacts from either foot. At phase III, two quick setup taps give the following shot 20% extra power. Holding a boot against the ball counts as one contact. A gap of 1.5 seconds after gentle control, or 1 second between firm contacts, starts a fresh count.

Kick with either tracked boot and squeeze its trigger past halfway for an instep. An instep volley connects while the ball is airborne.

Room Runner compares each strike with the same swing and contact at ordinary movement speed. Phases I and II limit the extra run-up's contribution to both forward pace and total launch speed. Phase III removes that limit. The run-up contribution depends on the direction of travel, swing speed and incoming ball.

### Freeroam ability switcher

Open **Settings → Gameplay → Abilities** in Freeroam. Select I, II or III to equip a tree through that phase. Select **Enhanced** on an equipped tree to try its enhanced effects. You can combine trees and adjust rare counts with the minus and plus buttons. Select **Off** to remove one tree or **Clear** to empty the loadout. Your Freeroam choices are saved in this browser.

A gold outline and question mark flag newly unlocked abilities. Open Abilities to jump to the first unread entry. Each marker lasts through its first viewing. Practice goals stay separate from your 3 Touch record.

With abilities equipped, the HUD shows practice goals, touches and lives for shots at the guarded goal. Press **A** on the right controller for the next ball. Starting-touch bonuses apply when you spawn the next ball. A protected retry returns to the original spot. A new ball after the last life starts fresh practice counters.

## Net damage

An exceptionally fast ball impact can rupture the back, side or roof of the net. The opening belongs to the existing deformable cloth: torn faces stop colliding, severed links release, and loose cord ends remain attached around the uneven edge. Ordinary catches still use the existing net response.

The ball must reach **36 m/s** to tear the net, and its speed into the cloth must also reach **36 m/s** relative to the moving cords. A glancing shot can stay in the net even when the ball is travelling faster. The same threshold applies to direct impacts and swept crossings on both goals. Shared material edges between panels are explicitly retained, including the corner where the side and back meet. Existing holes remain open and passable.

Damage lasts for the **whole 3 TOUCH run**. Scoring, losing one life and advancing to another chance do not repair the nets. At zero lives, the holes remain visible on the game-over screen. Choosing **Next run**, pressing right-controller **A** at game over, or explicitly restarting begins a new run with repaired nets. Launching Freeroam again also repairs them. Free-ball respawns, menus, recalibration and tracking recovery preserve damage. A legal goal still counts when the ball subsequently breaks through the net.

## Boot contact and flight

Player shots launch at 85% of their resolved speed, giving an unboosted shot a maximum launch speed of 32.3 m/s. The general ball physics ceiling remains 38 m/s. Firm drives shed excess upward speed progressively at launch. Low lifts use the usual contact response. Rising swings and airborne contacts allow extra height.

After a strike leaves the boot, sidespin can increase its flight pace by up to 8%. Firm shots headed high gain up to another 12% pace as their projected peak rises. This shortens travel time while preserving the flight path.

The follow-through correction addresses repeated contact after a firm strike. A tracked boot can outrun the ball at its speed ceiling, or accelerate and turn upward while the ball is still below that ceiling. These continuing overlaps can redirect an already-launched shot. The contact episode now releases that shot along its established direction rather than treating every overlap as another powered kick. The release also handles position separation, so correcting velocity alone cannot leave an upward position jump.

Power Strike and Volley Boost add speed at launch. The follow-through of that same swing leaves the boosted ball in free flight even across a brief tracking gap. A separate kick or trap can contact it again.

Genuinely separate kicks remain available. Ordinary controlled touches, rising kicks and curved shots continue through the existing contact solver. Returning from menu slow motion preserves the real speed of controller swings, so reduced simulation time does not multiply foot-impact power.

## Interface and rendering

Both goal frames now have rounded post/crossbar joints that match the existing frame radius. The corner and tube geometry share aligned circular segments and the same material, removing the missing outer corner and exposed flat tube ends. The four joints are static instances.

The navy, mint and lilac interface retains the lower 3 TOUCH HUD, visible menu cursor and compact result labels. HUD text retains its 25% reduction in local chromatic separation. Pitch markings remain filtered into the turf so distant lines and intersections stay continuous.

The optical effect still uses one reusable scene target and one composite pass, with each VR eye sampled separately. Settings update existing uniforms. Menu and HUD textures redraw only when their displayed state changes. The wind recordings add no textures or rendering passes.

## Files

| Path | Purpose |
| --- | --- |
| `index.html`, `styles/main.css` | Browser title and interface markup |
| `src/main.js`, `src/app.js` | Loading, VR session, game flow and menu time scaling |
| `src/settings.js` | Preference defaults, bounds and persistence |
| `src/game/challenge.js` | Chances, touches, lives and scoring |
| `src/ui/` | Shared theme, menus, HUD and calibration |
| `src/player/` | Controls, calibrated legs and boots |
| `src/physics/`, `src/render/` | Ball, goal nets, pitch paint, optical effects and motion sources |
| `src/keeper/`, `assets/models/keeper/` | Keeper behavior, animation and geometry |
| `src/world/`, `src/config.js` | Pitch and dimensions |
| `src/audio.js`, `assets/audio/` | Sound playback and all 18 sound-effect recordings |
| `vendor/three.js` | Included graphics library |

## Verification

V43 was inspected using front and oblique close-up CPU projections of the actual production geometry. All four joints align with the existing frame endpoints and 6 cm radius. The complete geometry loads and disposes through the existing field lifecycle. All game files except this README and `src/world/field.js` are byte-identical to V42.

The physics and gameplay results below belong to the unchanged V42 modules.

Verification uses the actual production physics, calibrated controller motion and convex boot geometry. Matched replays separate the first impact from subsequent follow-through impulses and position corrections. Additional checks cover curved shots, deliberate loft, separate follow-up kicks, close control, receiving and unchanged free flight.

Net tests cover both goals, side/back seams, other joined edges, intact catches below the rupture threshold, exceptional hard impacts, finite open-mouth boundaries and existing holes. Application checks exercise scoring, lost lives, life recovery, complete run loss, the game-over screen and restart, with real damaged topology retained until the new run begins.

The V42 release passed **72 checks**: 11 focused follow-through checks, 12 net checks, 16 independent physics/integration checks, 23 full-application checks and 10 net-lifetime checks. The follow-through suite includes 14 strong steady strokes and 18 accelerating variants. The first-impact position, velocity and spin match the restored V40 response in the compared traces.

| Matched contact replay | V40 maximum upward speed | V42 maximum upward speed |
| --- | --- | --- |
| Strong shallow contact, 40 m/s stroke at 10° | 9.484 m/s | 4.441 m/s |
| Strong shallow contact, 44 m/s stroke at 8°, full instep | 19.015 m/s | 7.890 m/s |
| Accelerating 24→44 m/s stroke at 15°, full instep | 16.696 m/s | 7.028 m/s |

These are specific generated controller replays, not universal angles or speeds imposed on every kick. The correction retains the first strike direction and its intended loft. Affected final release speeds can differ because the erroneous extra-contact sequence is removed; there is no global shot-power reduction. Ordinary mirrored curved shots retain their previous trajectories and score from 16 m at approximately ±2.97 m from the goal centre, 1.91 m above the pitch, with 0.52 m of sideways bend.

The reported 27 m/s diagonal side/back-corner escape is reproduced in V40 and contained by V42. The 90-shot seam discovery grid changed from 10 intact escapes to zero. The focused final suite separately checks 14 mirrored/ground corner cases and 32 panel/speed cases. Existing seam-adjacent holes remain passable in both directions. In the V42 replay, a calibrated 38 m/s boot stroke from 8 m reached the cloth at 33.694 m/s and tore it. V42 caught the same stroke from 10 or 16 m. The net-lifetime test keeps both goals damaged through scoring, a missed chance, life recovery and all three lost lives, then verifies full repair on Again.

Validation runs native production JavaScript and geometry, not a browser/GPU or physical-headset playtest. The controller replays are repeatable test movements rather than recordings from the latest user session.

Sound-file mapping: [SOUND_EFFECTS.md](SOUND_EFFECTS.md). Graphics library license: [THIRD_PARTY_LICENSES.txt](THIRD_PARTY_LICENSES.txt).
