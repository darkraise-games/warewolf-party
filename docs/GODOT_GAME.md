# Werewolf: Lies by Firelight in Godot

## Host the closed beta

For prebuilt server images, extract **Werewolf-Lies-by-Firelight-Compose.zip** from a GitHub Release. The images come from Docker Hub (`darkraise/warewolf-party-village` and `darkraise/warewolf-party-accounts`). Run `docker compose pull` and `docker compose up -d --no-build --wait`. The two local build ZIPs still support `docker compose up -d --build --wait`. Connect your existing gateway to the game on port 17971 and the account API on port 3000. Read [the server deployment guide](../apps/village/beta/Deploy.md) for routes, dashboard access, backups and updates. The Windows launchers below run a separate standalone host. Stop one host before starting the other.

## Choose a language

Open the language menu in the upper right of the title screen. Choose English, Tiếng Việt or Español. The game starts in a supported device language and falls back to English. The choice applies immediately and stays on this device or browser profile. Players in the same room can use different languages. Names, chat, private notes and room codes keep their original text. The illustrations on role cards stay unchanged.

## Play on Windows

Open [Werewolf - Lies by Firelight.exe](../apps/godot/exports/windows/Werewolf%20-%20Lies%20by%20Firelight.exe) from the built workspace. Godot runs solo games and nearby rooms directly in the app. Solo play needs no account, database, Node installation or network connection. Keep the server launcher files and web folder together if you plan to run a dedicated server.

Select a label or tap its location in the village. The inn opens **Story**, the chapel opens **Online**, the windmill opens **Wardrobe** and the campfire opens **Play**. The globe in the lower left is a shortcut to matchmaking.

1. Select your portrait in the upper left to edit your name, sound and motion settings. Choose **Wardrobe** to dress your traveler.
2. Choose **Play → Play solo**, leave Classic at six seats and choose **Seer** to try an investigation. Choose **Enter village** and **Deal the roles**. Bots fill the empty seats.
3. Read the secret card. Click **Conceal & return**, select another character in the square and confirm **Investigate**. Continue to dawn and check **Role** for your finding.
4. Select a speaker. **Ask** invites a nomination. Open **More** to find **Why?**, **Last vote?** and **Pledge vote**. **Why?** asks for the basis of today's accusation and **Last vote?** asks about their most recent ballot. Council buttons affect bot decisions. Free-form chat is for humans. A Knight can switch between **Knight** and **Discuss**. **Rules** shows this match's roles.
5. At trial select a living target and press **Vote**. Choose **Count ballots** when ready. You can abstain. A tied first ballot can trigger a runoff.
6. If you die, move as a spirit, chat with other spirits and keep predicting roles. Compare guesses and action history at the end. Any player can reopen a private lobby for a rematch.

Use WASD or click the ground during the lobby, council and endgame. Click a character to select or deselect them. Select two distinct characters for paired abilities. At night the game keeps player movement local. Keep your private screen out of sight of the group.

### Music and sound

Each of the 30 villages has its own instrumental theme, dark ambient soundscape, voting rhythm, nightfall call and discovery sound. Try switching villages on a tour or during room setup to hear the score change. Hearthwood has an owl and snapping branches, Winterbell has a carillon, and Glacier Gate has falling and cracking ice.

The score follows the active village in Story, solo and multiplayer games. The music recedes at night so the local soundscape comes forward. A pulse joins during voting. The same theme continues across turns, and music and ambience get quieter while you speak or hear another player. The home screen has its own theme and crackling fire. Card flips, choices, dawn, ballots and match results use shared cues.

Use the speaker during a match or **Music & sound** in settings to mute game audio. Voice chat has its own volume and mute controls. All tracks are bundled for offline play. The village themes were generated with Google Cloud Vertex AI Lyria 2 and edited into loops. The ambient layers, voting rhythms and effects were designed separately for each location.

### Read the council

The sun and moon dial shows the phase. The clock counts down in multiplayer and shows elapsed time in solo play. The book opens your full role card and findings. Choose **Keep card visible** to pin your portrait and role in the top bar. Tap the card to flip between **Show role** and **Hide role**. The speaker toggles sound.

In multiplayer, confirm your role action or vote, then tap **Finish Turn**. If you finish with an unused action you skip it, and an uncast ballot counts as an abstention. The room moves on when all connected human players finish or time runs out. Submitted choices still count if time expires. Bots and disconnected seats never hold up a turn.

Each player can use **Menu → Pause 30 s** once per match during discussion or voting. This freezes the turn clock and silences voice. The player who paused can resume early. After 30 seconds the room resumes automatically, even if that player disconnects. Opening the menu alone only pauses solo play.

Tap the diagonal arrows beside **Council** to enlarge chat. Use the inward arrows to shrink it. The larger panel grows with the window and leaves the action buttons within reach. Scroll up to read older messages. Return to the bottom to follow new ones. Incoming messages preserve your draft and cursor position.

Tap the **Council** heading for public claims, seats, character cards, Journal, History and Rules. The left arrow returns to the compact view. Tap the chevron on the compact panel to fold it and center the village. The **Council** button shows unread messages and reopens the panel. Chat drafts survive these changes. A new phase restores the compact view.

During discussion, tap a traveler, then choose **Ask**, **Defend** or **Accuse**. **More** shows extra questions, voting pledges and claims. **Vote** signals that you are ready for the trial. During the trial, select an eligible traveler and confirm your ballot separately.

**Journal** keeps your guesses private. **History** compares public stories. A change of role claim, contradictory checks on the same person in a single day, or a broken voting pledge can draw suspicion. The record shows what people said and how they voted. A claim can still be a bluff.

An orange circle marks the current speaker. A mint circle marks the person they are discussing. Your selection has a turquoise ring. Choose **History → Replay** to see a statement or resolved ballot acted out again in the square. Replays use the current positions and affect only your screen. Whispers stay private. **Traveler → Reduced motion** keeps the captions and markers while removing gestures. At the end of the match, stars mark the winners, including spirits.

For example, pledge to vote for Mira, then change your pledge to Bram. Only your last pledge counts. A first ballot for Bram keeps your word, even if the runoff forces you to choose someone else. An abstention leaves the pledge unscored. Repeating one accusation cannot give it the weight of multiple witnesses.

### Village tour and camera

Choose **Village tour** on the title screen to walk freely without a timer. Use the arrows or open the numbered list to jump to any of 30 villages. The mini globe in the lower left turns to highlight your selection. Each village opens in a full-map view. The dimensions in the list show width and depth in game units. Look for the campfire icon, then use **Home** to visit the square. Tap a distant road in the tour to walk there. The camera follows your traveler.

Tap the globe or press **G** to open the **World map**. Pick a marker on the chart, tap a dot on the globe or choose a name from the list. The gold line shows the shortest route through the network of 55 two-way connections. Drag the chart to pan, scroll or use **+** and **−** to zoom, and tap the target to fit the whole world.

Choose **Travel** to follow the route and enter the destination. **Back** or **Esc** cancels the trip before arrival. Reduced motion skips the journey animation. Only the village you visit loads as a walkable 3D scene.

Try the island bridges of **Lotus Bay**, follow the winding orchard roads of **Red Orchard**, or find the temple courtyards of **Sunstone**. Each map has its own camp, inn, chapel, mill and approach paths.

In **Play solo** or **Host a party**, tap the globe and choose **Use village** or use the selector above the live preview. Your choice sets the village for everyone, including spectators and rematches. Matchmaking picks a shared village automatically. **Explore for tracks** controls the optional clue rules independently.

| Action | Mouse or touch | Keyboard |
| --- | --- | --- |
| Walk | Tap or click the ground | WASD, relative to the camera |
| Pan | Drag the ground | |
| Zoom | Pinch, scroll or tap + / − | + / − |
| Change angle | Eye button | C |
| Turn | Right-drag or tap the circular arrow | Q / R |
| Follow your traveler | Target button | F |
| Open or close the world map during the tour or room setup | Globe or Back | G |
| Show the whole village | Map button | M |
| Return the camera to the square | Campfire button | Home |

Your camera is private. A phase change brings the group back to the council. During a match, walking is available in the lobby, discussion and endgame. Spirits can also roam locally. Choose the daytime tour for uninterrupted sightseeing.

### Larger villages

Choose **Play → Play solo** or **Host a party**. Standard and custom decks allow up to 16 seats. **Twilight** and **Crossroads** start at eight. Quick Hunt stays at three to five. Empty private seats get bots. Bluetooth has a separate limit of five guest connections.

Choose **Seats** to see the numbered roster. Tap a name or character to select it. A turquoise ring marks a target. Select the same seat again to clear it. Night actions and ballots also show eligible seats in **Council**. **Role** keeps your findings private.

| Deck | Role | Private clue |
| --- | --- | --- |
| Twilight | Bellkeeper | Count wolves among your nearest living neighbors at dawn. The circle wraps around. |
| Twilight | Medium | At night, choose a spirit. Learn their role at dawn. |
| Crossroads | Cartographer | Select two living seats at night. Count living wolves between their numbers at dawn. Exclude the endpoints and do not wrap around. |
| Crossroads | Archivist | Count wolf votes for the ballot leader. A tie gives no clue. |

All four roles win with the village. For practice, select a deck and choose **Your role**. Custom decks can mix the new roles with the original 24.

### Custom game sets

In **Play solo** or **Host a party**, pick a built-in set and choose **Customize** to edit a copy. Use **+** and **−** to change role counts. Select a portrait for its rules. The total determines the seat count. Include 6–16 cards, at least one wolf and fewer wolves than half the seats. Only ordinary Werewolves and Villagers can repeat. **Use set** applies the mix for this session, including as a guest. Quick Hunt keeps its own rules. **New set** there starts from six-seat Classic.

To save, set bot difficulty, exploration and the private turn timer in setup, then choose **Customize**, enter a name and choose **Save set**. Guests can select **Sign in to save** and return to the same draft. Each account can keep 30 sets. **My sets** lets you load or delete them. Edit a loaded set and confirm replacement to update it, or enter a different name to keep both. The village and solo practice role stay separate. Saving a set leaves traveler progress unchanged.

#### Reading balance points

The editor estimates strength as you change cards. Green points favor the village and coral points favor the wolves. Select the balance score to see each role and adjustment. For example, eight-seat Classic gives the village 19 points from four Villagers, a Seer and a Doctor. Two Werewolves plus their shared night attack give the wolves 23 points. Dividing 19 by 23 and multiplying by 100 gives **83/100** after rounding.

Scores of **80 or more** suggest the two sides are close. Below 80, the editor shows which side has the advantage and offers a same-size swap when it finds one that improves the score. Its button previews the new score. Select **Undo swap** to restore the previous cards before editing again. You can still play or save any legal mix.

These points are design estimates. The calculation accounts for the shared attack, coordinated votes in larger packs, a Wolf Cub with an ally, multiple protectors, Seer interactions and **Explore for tracks**. Separate goals such as the White Werewolf’s can make a two-sided comparison misleading. Player skill, bot difficulty and strategy affect the outcome. The score does not represent a win probability. Existing saved sets are scored when viewed.

### Other ways to play

- **Quick Hunt** has three to five seats, one night and a single ballot. With four or five seats one player becomes Scout. A tie favors the wolf.
- **Story** follows a traveler across 30 villages. Each victory opens the next page. Stages 1–10 are available to guests. Stages 11–30 require sign-in.
- **Explore for tracks** lets you click the inn, chapel or mill sign during discussion, or walk nearby and press **E**. Footprints show your route. Arrive to collect one private clue per morning. Your Journal opens and saves each search for the rest of the match. After an overnight death, the victim and a surviving wolf share a location when a wolf survives. Other villagers can be there too. This extra information changes balance.
- Local traveler records track wins, role mastery, awards and chapter progress. Private match notes clear on rematch or exit. The Firelight Journal keeps your story choices. Results are casual and local.

### Firelight Journal

Open **Story** at the inn. Follow the numbered road from Hearthwood to Briarwatch. Select a village or use the arrows to turn the journal pages. Drag the map to pan and use the zoom buttons or mouse wheel for a closer look. The journal shows the mystery, your role, the villagers in play and the special objective. Win to write the discovery into your book. Revisit completed entries to read the story again.

Six acts follow the trail of a shared fire and a missing court record. After winning stages 5, 10, 15, 20 and 25, choose **By the fire** to meet a witness. Record their testimony or seal it to protect someone. The next act opens with the consequences. Stages 14 and 23 let you experience a memory through a wolf’s eyes.

Open **By the fire** on the story map to revisit any witness whose act you have completed, including on an older save. Choose **Reconsider** to change your answer. The stars and victories you earned stay intact.

Win stage 30 to open **The final page**. Three choices are always available. Recording all five accounts unlocks a fourth ending. You can revisit the final page without repeating the last battle. The journal saves your latest ending and reopens the page if you change an earlier choice.

Every stage has a fixed setup. You begin as the Seer in a six-seat match. Later stages introduce searches, lovers, pack roles and custom groups. The final trial brings together 16 players and 15 distinct roles.

A victory earns one star, with another for surviving and another for completing the journal objective in that victory. Losing gives zero stars. The game keeps your best single result per stage for a maximum of 90 stars. Existing chapter victories carry over as one star each, plus one for any old bonus seal.

If you die while a story match is still going, choose **Continue** to watch as a spirit or take your final action. **Restart** deals the same stage again without scoring the abandoned attempt. **Skip to results** passes any final action and lets the bots finish. Your side can still win and earn stars. If your death ends the match, the results open immediately.

After stage 10, sign in or register with the account service. Choose **Back to story** to continue with your local progress. Entering a later stage checks your session online and runs the solo match on your device. If you use your own account server, update its traveler API with the bundled version to sync stars, witness choices and the final page. Older servers may reject saves containing the new choices.

## Character cards

Choose **Wardrobe** on the title screen or in **Traveler**. Drag to rotate your 3D traveler. Pick an outfit, accessory, cloak color, hairstyle, hair color and complexion, or tap **Shuffle**. Choose **Store** to fill one of three slots and tap a saved look to try it on. **Replace** updates that slot. **Equip** saves the current outfit and any changes to your slots. **Cancel** discards this visit’s edits.

All six outfits and three accessories are available offline. The village and public character cards show your equipped look. Matchmaking may adjust your cloak color so players are easier to distinguish. The saved looks stay private and can travel with your cloud save.

Open the gear next to your portrait, adjust **Render quality** or **HUD scale**, then choose **Save traveler**. In a match the gear saves changes as you make them. Solo play pauses while these settings are open. Multiplayer continues. Both preferences stay on this device.

At 100%, controls keep the same pixel size as in the original 1280 × 800 window. A larger window gives you a wider space between controls. Choose a scale from 70% to 200% to adjust their size. If the layout would extend past the screen, the game reduces it to fit. Fold the Council to see a wider view of the village, including the wooded roads beyond the square.

| Quality | Village render target | Model detail and effects |
| --- | --- | --- |
| Low | 78% of each display dimension, up to 1280 × 720 | Simpler meshes, fewer particles, no sun shadows, 30 FPS cap |
| Medium (default) | Native up to 1920 × 1080 | Refined meshes, sun shadows, 2× MSAA |
| High | Up to 2560 × 1440 | Smoother characters and scenery, 4× MSAA, double-resolution wardrobe preview |
| Ultra · 4K | Up to 3840 × 2160 | Highest model detail, 4× MSAA, triple-resolution wardrobe preview |

The village keeps the display aspect ratio. High and Ultra render extra samples on smaller screens and scale them down. Choose Medium or Low for slower devices.

Travelers turn, lean and swing their arms as they walk. Select another player for a local greeting. Public discussions trigger gestures and reactions. **Reduced motion** independently disables these flourishes while retaining movement, selection rings and speaker indicators.

During a match, open **Council**, tap the cards icon and select a traveler. You can inspect their public appearance and status without seeing their role. **Role** still opens your own private role card. **Block** hides free text and voice and keeps that pair out of future matchmaking tables on this host. Public game actions and votes remain visible. **Report** sends the selected reason and room reference to the local operator. Reports exclude chat, private findings and audio. A guest block applies to the installation and server address. Ranked play uses the account identity instead.

## Find a match

Choose **Online** to connect automatically. The Windows and Android beta clients use `ww.quangtc.dev` for matches and sign-in. The Web client uses its own site. For local gameplay, start Compose and open `http://127.0.0.1:17971` in a browser. Browser accounts require the gateway. Returning to the native main menu restores offline play.

- **Quick Hunt** seats 3, **Classic** seats 6, **Twilight** seats 8 and **Crossroads** seats 16. Waiting counts update while you browse. Choose **Join** to enter a queue. All seats require human players. You can cancel before the deal.
- Everyone gets a village name. The game assigns distinct cloaks while colors are available. Use seat numbers for larger tables. Council moves are public. Shared displays and free-form daytime chat are available in private parties only.
- The table starts automatically. The server allows 45 seconds for night, 90 for discussion and 35 for a ballot. Everyone can continue early. Missing choices expire when the phase ends. The clock keeps running if someone leaves, including the first player to join.
- Choose **Find another match** after the verdict to queue again. An intentional departure gives up your seat. Brief interruptions reconnect in the same running client while the room exists.

### Ranked Classic

Hosts linked to an account service can offer **Online → Ranked Classic · Standings**. Use **Sign in to compete** and return to the standings to join the queue. The six-player Classic table uses server timers and village aliases during play. On the leaderboard your account username is public. Each account starts at 1,000 points on that host. Each losing player transfers 6 points to each winner. In a full match the wolf gains or loses 30 points and each villager gains or loses 6. A player who leaves early forfeits. If no eligible winners remain, only forfeiting players transfer points to the remaining players, and nobody earns a win. Equal ratings share a rank. The next rank counts everyone ahead, so two joint leaders are followed by rank 3. The standings list all eligible players in pages of 50 and show your own rank above the list when signed in. Existing ratings carry forward. The host records one result per account. Operator-closed rooms without a verdict award nothing. Private matches, casual games and uploaded traveler totals never set a rating.

## Account and cloud saves

Choose **Sign in** on the title screen or open **Traveler → Account & cloud saves**. After sign-in, the title screen shows **My account**. Sign in with an email and password or create an account. Account services are selected automatically. Nearby hosts never handle your account login.

Compare the local and cloud copies. **Save to cloud** uploads this device's traveler. **Restore to device** replaces local progress. These actions ask before overwriting an existing copy. They do not merge the two copies. When both match, **Auto-save this session** can send subsequent local saves until you sign out or your sign-in expires. Refresh if another device has saved progress. A failed upload leaves your local progress intact.

Cloud saves include your name, full traveler appearance, casual results, mastery, stages, star ratings, legacy seals and awards. Music, motion, connection settings, private notes and active rooms stay local. Sign-in lasts up to one hour. Sign out on a shared computer. Signing out leaves the local traveler available to the next person on that device.

## Private parties

Native players choose **Play**, then **Host a party** or **Join a village**, then choose a connection. Use matching app versions. The host keeps the game in the foreground. A room code works only with its host.

### Wi-Fi or hotspot

1. Connect the devices to the same trusted Wi-Fi network, or enable a hotspot on one phone and connect the others. No internet connection is needed. Wi-Fi traffic is unencrypted. Some guest networks and hotspots prevent device-to-device connections.
2. On the host, choose **Wi-Fi or hotspot**. If several networks are available, select the shared one. Choose the deck and select **Enter village**.
3. Share the Wi-Fi room code shown in the lobby. Guests choose **Wi-Fi or hotspot** and type that single code, with or without dashes. The code includes the local connection information and works without internet. A shared display can use the same code without taking a seat.

### Bluetooth on Android

1. Pair each guest phone with the host in Android settings before opening the game. Switch Bluetooth on. Wi-Fi and mobile data can stay off.
2. Choose **Play → Host a party → Bluetooth**. Allow Nearby devices if prompted and tap **Refresh**. Choose **Open Bluetooth party**, set the deck and enter the village.
3. Give each guest a different slot from the range shown in the lobby. On each guest choose **Play → Join a village → Bluetooth**, select that slot and tap the paired host's name. Enter the room code. If a slot fails, check the pairing and choose an unused slot.

The Kotlin component carries socket traffic only. It supports up to five guest connections depending on Android hardware. The game itself runs the room in GDScript. Wireless operation and simultaneous guest capacity still require physical device testing. Bluetooth is unavailable in the Windows, browser and iOS builds.

### Online server

Choose **Online server** to host or join a party automatically. Share the eight-character room code with friends. Browser players can open the same site and join with this code. For a separate Windows server on a trusted LAN, run [Host Party.cmd](../apps/godot/exports/windows/Host%20Party.cmd). This optional launcher serves local browser players on all interfaces until you close the console. For native LAN parties, use **Wi-Fi or hotspot**. Keep the web folder beside the windows folder. The browser offline cache requires a secure origin or localhost.

### Playing together

Select **Time per turn** when creating a private room. Choose 15 seconds to 5 minutes, with 60 seconds as the default. Wait for your friends to join before tapping **Ready**. The room deals automatically once everyone is ready, filling open seats with bots. The same limit applies to each new phase, including special role decisions and runoffs.

The connection host plays under the same rules as everyone else. A brief disconnect triggers a retry in the running client. Any player can free a disconnected lobby seat. Leaving intentionally gives up the seat. An online room continues if its creator leaves. A nearby room needs the hosting device to stay connected and running.

The [Android debug APK](../apps/godot/exports/android/WerewolfLiesByFirelight-debug.apk) supports ARM64 and x86-64. Solo and nearby games work inside the app without an additional server installation.

### Voice chat

Voice starts off in private parties and casual matchmaking. Select **Join voice** under the phase banner or **Voice chat** in enlarged chat, then **Join and listen**. Listening leaves your microphone off. In casual matchmaking you may be speaking with strangers. Choose **Microphone mode** in **Traveler settings**, in-match **Settings** or **Voice chat**. The game remembers your choice on this device. Once a second player joins your channel, you can speak.

- **Push to talk** is the default. Hold **V** or the **Talk** button to speak. Release to stop. Each hold ends after one minute.
- **Open mic** starts muted. Tap **Unmute mic** to speak hands-free, including while typing. Tap **LIVE · Mute** to stop. Changing modes or channels, opening settings, losing focus or being left alone in the channel mutes the microphone. Tap **Unmute mic** to resume.
- Mint bars above a traveler show who is speaking. The game audio switch controls music and effects separately.
- **Party** connects everyone who opted in before the deal and after the result. During discussion, living players use **Council** and eliminated players use **Spirits**.
- Select the channel or speaker name to adjust **Voice volume**, mute individual players or **Leave voice**. The volume setting lasts until you close the game. Voice pauses when the game loses focus or your role is open. Reconnecting requires joining voice again.
- At night, living pack members share **Pack chat** for private text and opt-in voice when at least two pack members remain. Use **Seats** or tap a villager to choose a target. The channel closes at the end of the night action phase. Messages stay out of public history and shared displays. Other night roles act independently.
- Ballots, pauses and other private action phases are silent. Shared displays and solo games have no voice. Ranked play only permits private pack communication at night.

Only use plain LAN connections on a trusted network. The host forwards audio without recording it. Other participants could still record it. Browser microphone access requires HTTPS or localhost, so players on a plain LAN browser URL can listen only. Android may ask for permission the first time you speak. After granting access, hold **Talk** or tap **Unmute mic** again.

## Server dashboard

To preview locally, run [Local Server.cmd](../apps/godot/exports/windows/Local%20Server.cmd). Open the game at `http://127.0.0.1:17971` and management at `http://127.0.0.1:17972` in separate tabs on that computer. This launcher accepts local connections only.

The web dashboard belongs to the dedicated server. Nearby Wi-Fi and Bluetooth rooms have no administrator port. With **Host Party.cmd** open `http://127.0.0.1:17972` on the server computer.

- The operator can view room occupancy and phases, pause or resume searches, close a room, review reports, suspend or restore access, inspect the top 50 standings and read recent activity. Pausing clears the queue. Active matches continue. Closing a room disconnects all its players.
- The standalone operator console is local. Anyone with access to that computer can operate it. Compose adds a dashboard password. Keep this listener on loopback and outside public reverse proxies. The dashboard has no voice streams.

## Run from source

See the [village performance review](GAME_PERFORMANCE.md) for the repeatable render benchmark, measurement limits and results across the menu, council, street and overview cameras.

Use the repository's Node and pnpm prerequisites, downloaded Git LFS artwork, and Godot 4.5.1 standard edition. Set GODOT_BIN to the absolute path to the editor executable if it is not on PATH. The launcher also detects the project-local Windows editor in .superpowers/godot451. The first asset import takes longer than later runs.

```sh
pnpm install --frozen-lockfile
pnpm game
pnpm game:check
pnpm game:export Windows Web Android
pnpm game:host
```

On Windows, exports are staged in `apps/godot/exports` and published automatically to `D:\Games Test\Werewolf-Party`. Launch `windows\Werewolf - Lies by Firelight.exe` from that folder. The server launchers use the adjacent `web` folder. The Android build is `android\WerewolfLiesByFirelight-debug.apk`. Packaging with `python apps/village/archive.py` also sends both verified ZIPs to `D:\Games Test`. A delivery error fails the command. To retry delivery without rebuilding, run `node apps/village/publish.mjs Windows Web Android Archives` with just the finished targets.

Use pnpm.cmd in PowerShell where script policy requires it. The export command accepts individual targets, for example `pnpm game:export Web`. Install the corresponding Godot templates. Windows packaging uses the Windows Node executable running the build. Android export uses Python 3, Android SDK platform 35, Build Tools 35.0.0, JDK 17, the Kotlin compiler (tested with 2.1.21) and Godot debug signing. Set ANDROID_HOME, JAVA_HOME, KOTLIN_HOME and GODOT_TEMPLATES. The latter points to the 4.5.1.stable directory containing the stock Android templates. The build packs the Bluetooth transport into the templates. The JDK runs Android build tools only. The host command uses loopback by default. For a trusted LAN, set VILLAGE_BIND to the host's LAN address. The browser build is served on port 17971. Source assets are copied into a generated art directory. Exported files and editor caches are ignored by Git.

The default native domain comes from `BETA_DOMAIN` in `apps/village/beta/.env.example`. A build environment can override `BETA_DOMAIN` for a separate channel. Exporting derives the WSS game address and HTTPS account origin together. The Web client uses the page origin. Old player-entered addresses are ignored. Moving the service behind the same hostname needs only deployment and DNS changes.

After exporting Windows and Web, run `pnpm game:package` (or `python apps/village/archive.py`) to build the account API and verify both archives. The root Compose file is for source development. The beta Compose file runs from either extracted ZIP.

### Shared development host

After exporting Web, run `docker compose up -d --build --wait` from the repository root. The village service mounts the generated host and Web export. The development gateway routes game and account requests from a single browser origin. Open `http://127.0.0.1:17971` in a browser or connect the native game to `ws://127.0.0.1:17971`. Use `http://127.0.0.1:3000` for the account API. HTTP account connections are restricted to loopback. The existing PostgreSQL database stores cloud saves in the user's private settings. No new database migration is required.

The standalone host reads `VILLAGE_MATCHMAKING=1` to enable the casual queues. The Windows LAN launcher and the local Compose stack set this automatically. Native nearby games use private rooms only. Each Godot host owns its own in-memory queues and active matches.

For split deployments, `VILLAGE_GAME_ORIGIN` overrides the HTTPS base and `VILLAGE_ACCOUNT_ORIGIN` overrides only the account API. For local native testing, launch with `-- --server=ws://127.0.0.1:17971 --account-server=http://127.0.0.1:3000` against the packaged Compose stack. These are developer launch options. No server fields appear in the player menus.

For remote hosting, serve the village behind HTTPS with WebSocket upgrades and the original Host header. Use the same browser origin for the Web build and its socket. Serve the account API over HTTPS and include the Web origin in its CORS configuration. Use production server settings for the API. The development Compose stack is for local use.

### Operating a shared host

The host-only archive can also run on a computer with Node.js 22 or later. In the extracted folder, set `VILLAGE_MATCHMAKING=1` and run `node host.cjs 17971 web`. The standalone game listens on loopback unless `VILLAGE_BIND` selects another address. Set `VILLAGE_MANAGEMENT=1` to enable the dashboard without queues, or `0` to disable it. Set `VILLAGE_ADMIN_PORT` to change the standalone management port. The packaged Compose stack publishes the password-protected dashboard on host loopback.

Choose one host process per community data file. `VILLAGE_STATE` selects its path. The default is `.werewolf-party-server.json` in the server user’s home directory. Nearby games have no community data file. The beta Compose stack stores the file on the community volume. Reports, block lists, suspensions, standings and up to 100 recent actions persist. Rooms and queues are in memory. The dashboard warns if a write fails.

To offer ranked play, provide the same dedicated random `VILLAGE_RANK_KEY` of at least 32 characters to the NestJS account service and standalone village service. Keep it on the servers only. Enable matchmaking, use WSS with HTTPS for remote play and restart both services. The authenticated account endpoint issues a short-lived pass bound to one village connection. The game never sends the cloud access token to the village host. Nearby games do not affect ranking. The host ZIP includes the account service for Compose. Running only host.cjs leaves the account service offline.

#### Optional HTTPS hosting

For direct HTTPS and WSS, set `VILLAGE_GAME_ORIGIN` to the public HTTPS origin including any nonstandard port. Set `VILLAGE_CERTIFICATE` and `VILLAGE_PRIVATE_KEY` to the paths of the certificate chain and key. Choose the game bind address with `VILLAGE_BIND` and the port with the first server argument. Omit the trailing slash from origins.

To enable authenticated remote administration, use a separate hostname covered by the certificate. Run `node provision-admin.cjs <new-private-directory>` once outside the web directory. Keep `operator.key` with the administrator. Set `VILLAGE_ADMIN_HASH_FILE` to the server copy of `operator.sha256`, `VILLAGE_ADMIN_ORIGIN` to the separate HTTPS origin and `VILLAGE_ADMIN_PORT` to the matching port. The interface defaults to loopback. Use `VILLAGE_ADMIN_BIND` to choose a private management interface. Sign in with the generated key and sign out when finished. Leaving these settings unset keeps the dashboard local.

On a Mac with Xcode, Godot and matching export templates, set the Apple team ID and your bundle identifier in the iOS preset. Run `pnpm game:export iOS` to generate the Xcode project and complete signing there. See [Godot iOS export](https://docs.godotengine.org/en/4.5/tutorials/export/exporting_for_ios.html) and [preset options](https://docs.godotengine.org/en/4.5/classes/class_editorexportplatformios.html).

## Architecture and verification

- [Godot project](../apps/godot/project.godot) uses **D · Refined Low Poly** throughout the menu, Traveler, lobby and matches. The [shared mesh builder](../apps/godot/refined_meshes.gd) rounds silhouettes and bevels edges while preserving the original proportions, colors and lighting. The game retains its painted role portraits. [Geometry checks](../apps/village/check_geometry.gd) cover the village, all 12 traveler appearances, replacements and spirits.
- [Village authority](../apps/village/room.mjs) wraps GameSession and QuickHuntSession. The room advances phases when eligible players finish or the deadline expires. The shared engine validates actions and decides victory.
- [Council logic](../apps/village/council.mjs) uses each bot's observations, public statements and ballots. [Evidence scoring](../apps/village/evidence.mjs) discounts old information and tracks each speaker's credibility. The dialogue is authored and does not interpret arbitrary text.
- [Transport](../apps/village/transport.mjs) supplies private rooms and [casual queues](../apps/village/matchmaking.mjs) over WebSockets. [Local browser play](../apps/village/local.mjs) uses the same rules bundled in JavaScript. The [traveler API](../apps/api/src/users/traveler.controller.ts) uses NestJS accounts and checks each cloud save against the previous revision.
- [Nearby checks](../apps/village/check_nearby.gd) simulate the offline roles, decks, Quick Hunt and story chapters. Local sockets exercise a host, guest and shared display. These tests do not establish rule-by-rule equivalence to the dedicated TypeScript engine.
- [Village tests](../apps/village/game.test.mjs) exercise all presets, custom decks, Quick Hunt, campaign objectives, bot reasoning, private data, shared display, reconnect and group play. [Motion checks](../apps/village/check_motion.gd) cover gestures, routes, reduced motion, spirits and winners. [Game check](../apps/godot/check.gd) drives Godot from deal to rematch and checks chapter entry. To capture development renders, run the editor against a running host with `--path apps/godot -- --capture`.

`pnpm game:check` also launches three separate Godot clients for a matched Quick Hunt. [Cloud integration checks](../apps/village/check_cloud.gd) require a disposable API with a test database and Redis at `http://127.0.0.1:19782`. Run Godot with `--path apps/godot --headless --script ../village/check_cloud.gd` to exercise registration, sign-in, conflicting saves, restore and sign-out. Use `--path apps/godot --headless --script ../village/check_sets.gd -- --with-sets` against the same disposable service to check sign-in during editing, save, reload, replace and delete.

[Voice tests](../apps/village/voice.test.mjs) exercise channel separation, opt-in, mute and relay limits. The [Godot voice check](../apps/godot/check_voice.gd) routes a generated tone through the capture bus, two connected seats, playback and the 3D speaking indicator without using a hardware microphone.

[Community tests](../apps/village/community.test.mjs) cover signed six-player ranked tables, stored results, suspensions, blocks and queue management. To test admission with the disposable account service, run a local ranked host on port 19786 with the same dedicated test key and append `-- --with-ranked` to the cloud check command.

Outstanding work includes native iOS signing and verification, physical phone hosting and multiplayer checks, human balance testing, deployment and store release. The original clients keep separate rooms and progression.

### Bot simulations

After building the engine, run `node apps/village/simulate.mjs 100`. The harness plays a simulated first seat alongside the room's bots. It runs 100 seeded deals at each of three difficulties per table size. All 1,500 revised matches finished. These are village wins out of 300 games per row, using the same seeds for both runs.

| Mode | Seats | Previous bots | Revised bots |
| --- | ---: | ---: | ---: |
| Quick Hunt | 3 | 48 | 103 |
| Quick Hunt | 5 | 78 | 85 |
| Classic | 6 | 184 | 180 |
| Classic | 8 | 82 | 86 |
| Classic | 12 | 69 | 69 |

The 8- and 12-seat games still favor wolves in this simulation. Try six-seat Classic first. Human groups can coordinate, question claims and change strategy in ways the simulated table does not capture. Check those groups before changing the deck rules.
