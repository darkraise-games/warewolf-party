# Werewolf: Lies by Firelight interface and style

[A4 main menu in Godot](artwork/village-menu-a4.png) · [Original visual concept](artwork/hearth-and-howl-proposal.png)

The title screen uses the Hearthwood village map (A4) with an enlarged wolf crest and title. The labels follow the buildings as the window changes size. Select the inn, chapel, windmill or campfire to open the corresponding menu. **Play** opens solo play, Quick Hunt and private parties. **Story**, **Online** and **Wardrobe** open the campaign, matchmaking and outfit editor directly. The badge uses the equipped traveler's 3D head. Both the badge and the gear open settings.

## Controls and models

Secondary actions, text fields and dropdowns use the same brass-edged blue inset across setup, settings, wardrobe, party hosting and the council. Amber marks primary actions and active choices. Dropdowns use a diamond for the selected item. Wardrobe swatches retain their dye color when hovered.

The portrait opens **Traveler settings**. [Render quality](GODOT_GAME.md) controls the independent 3D viewport, model detail and anti-aliasing. The 3D rig uses distance-based strides, jointed legs, opposing arm swings and separate head and chest movement. The speaker and listener react to public lines. Private messages never trigger those gestures.

## Council

The live match has a sun-and-moon clock, four round controls and a compact Council. The gear opens settings without leaving the game. The header opens the detailed panel. Its chevron folds the log and pulls the camera back for a centered view of the village. The compact panel uses a single render of the travelers’ 3D heads per deal. Full names remain available by opening the detailed view. The private role screen keeps its original art and controls.

The three discussion plaques ask, defend and accuse. **More** opens the extra questions, pledge and claims. **Vote** advances toward the trial. The ballot remains a separate action.

Run the Godot script `../village/check_expansion.gd` from the game project with `-- --review-hud` to capture the 16-seat match and all three interface languages at High quality.

## Hollow Carved

[TrueType font](../apps/godot/hearth/HollowCarved.ttf) · [Outline source](../apps/village/hollow_carved.py)

An original wedge-serif display face with small caps, tabular figures, and Spanish and Vietnamese characters. It covers 314 Unicode code points. Use it for headings, the clock, and prominent actions. Keep the regular UI face for names, chat, clues and body copy.

The built font ships in the project. To edit it, use Python with fontTools and run `python apps/village/hollow_carved.py` from the repository root. Reimport in Godot and run `pnpm game:check` for the language, folded council, selection, and multiplayer tests.

