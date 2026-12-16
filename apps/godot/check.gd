extends RefCounted


func run(game):
	var tree = game.get_tree()
	var capture = "--capture" in OS.get_cmdline_user_args()
	var deadline = Time.get_ticks_msec() + 65000
	while game.catalog.is_empty() and Time.get_ticks_msec() < deadline:
		await tree.process_frame
	if game.catalog.is_empty():
		push_error("No host connection")
		tree.quit(1)
		return
	if "--online" in OS.get_cmdline_user_args():
		await online(game, deadline, capture)
		return
	# Exercise native hosting against loopback only.
	var portable = game.private_host != ""
	if portable:
		game.host_party()
		if capture:
			await shot(game, "host-options")
		if not await game.lan.start("127.0.0.1"):
			push_error("Could not start the bundled LAN host on loopback")
			tree.quit(1)
			return
		while game.catalog.is_empty() and Time.get_ticks_msec() < deadline:
			await tree.process_frame
		if not game.pools.is_empty() or game.address != game.lan.url or not game.lan.running():
			push_error("Nearby host was not isolated from online matchmaking")
			tree.quit(1)
			return
		if capture:
			await shot(game, "hosting")
		game.home()
	if not await preload("res://check_voice.gd").new().run(game, capture, self):
		return
	if portable:
		var previous_server = game.lan.server
		game.lan.shutdown()
		while (
			(game.catalog.is_empty() or is_instance_valid(previous_server))
			and Time.get_ticks_msec() < deadline
		):
			await tree.process_frame
		if (
			game.catalog.is_empty()
			or not game.pools.is_empty()
			or game.address != game.private_host
			or is_instance_valid(previous_server)
		):
			push_error("Could not stop hosting and restore private play")
			tree.quit(1)
			return
		print("Verified Godot nearby hosting and private play on loopback")
	if capture:
		await shot(game, "home")
		game.settings()
		await shot(game, "traveler", .85)
		game.cloud.open(true)
		await shot(game, "account", .7)
		game.home()
	game.configure(true)
	await tree.process_frame
	game.role = "SEER"
	game.explore = true
	game.create(true)
	var last = ""
	var spoke = false
	var questioned = false
	while Time.get_ticks_msec() < deadline:
		await tree.create_timer(.13).timeout
		if game.last_error != "":
			push_error(game.last_error)
			tree.quit(1)
			return
		var v = game.state
		if v.is_empty() or game.waiting:
			continue
		var key = str(
			v.match,
			v.rev,
			v.get("lines", []).size(),
			v.get("actions", []).size(),
			v.get("trails", []).size()
		)
		if last == key:
			continue
		last = key
		print("Game check ", v.phase, " match ", v.match, " rev ", v.rev)
		if v.phase == "LOBBY":
			if v.match == 2:
				game.leave()
				while not game.state.is_empty() and Time.get_ticks_msec() < deadline:
					await tree.process_frame
				game.chapters(0)
				if capture:
					await shot(game, "chapters", .65)
				game.start_chapter(0)
				while game.state.is_empty() and Time.get_ticks_msec() < deadline:
					await tree.process_frame
				if game.state.get("phase") != "LOBBY" or game.state.deck != "classic":
					push_error("Could not enter the first chapter")
					tree.quit(1)
					return
				# Exercise the room handoff without persisting test progress.
				game.profile.chapter = 1
				game.profile.stars = [1]
				game.advance_story()
				while (game.chapter != 1 or game.state.is_empty()) and Time.get_ticks_msec() < deadline:
					await tree.process_frame
				if game.state.get("seats") != 8 or not game.state.explore:
					push_error("Chapter transition failed")
					tree.quit(1)
					return
				print("Verified chapter entry and transition")
				game.theme_music.stop()
				game.theme_music.stream = null
				await tree.create_timer(.15).timeout
				print("Godot completed a match and returned to the lobby")
				tree.quit()
				return
			game.command({"type": "start"})
			continue
		if game.reveal:
			if capture:
				await shot(game, "secret")
			game.reveal = false
			game.draw_match()
			if capture:
				await shot(game, "night")
				game.tab = "Rules"
				game.draw_match()
				await shot(game, "guide")
				game.tab = "Council"
				game.draw_match()
		if v.phase == "GAME_OVER":
			if capture:
				await shot(game, "end")
			game.command({"type": "rematch"})
			continue
		if v.phase == "DAY_DISCUSSION" and not spoke:
			if v.canSearch:
				if capture:
					await shot(game, "day", 2.65)
				var sign = game.world.markers[1]
				game.world.click(game.world.cam.unproject_position(sign.position))
				if game.world.travel != 1:
					push_error("Could not select the chapel")
					tree.quit(1)
					return
				if capture:
					await shot(game, "walk", .58)
				continue
			spoke = true
			if game.person(v.me).alive:
				if v.trails.is_empty() or v.trails.back().place != 1 or game.tab != "Journal":
					push_error("Missing chapel tracks")
					tree.quit(1)
					return
				if capture:
					await shot(game, "tracks", .55)
				game.tab = "Council"
				game.world.walk_to(game.world.actors[v.me].home)
				for p in v.players:
					if p.id != v.me and p.alive:
						game.pick(p.id)
						game.say("ask")
						break
				continue
			elif capture:
				await shot(game, "day", 2.65)
		if v.phase == "DAY_DISCUSSION" and spoke and not questioned and game.person(v.me).alive:
			questioned = true
			game.tab = "History"
			game.draw_match()
			if capture:
				var replay = game.stage.find_children("*", "Button", true, false).filter(
					func(b): return b.text == game.t("Replay")
				)
				if replay.is_empty():
					push_error("Missing public exchange")
					tree.quit(1)
					return
				replay.front().pressed.emit()
				await shot(game, "exchange", .84)
			game.tab = "Council"
			game.draw_match()
			game.say("why")
			continue
		if not v.actions.is_empty() and not v.actions[0].ids.is_empty():
			var a = v.actions[0]
			var id = a.ids.back()
			var center = game.world.actors[id].node.position + Vector3.UP * 1.29
			game.world.click(game.world.cam.unproject_position(center))
			if not game.target.has(id):
				push_error("3D seat selection failed")
				tree.quit(1)
				return
			game.command({"type": "act", "action": a.label, "targets": [id]})
		else:
			game.command({"type": "next"})
	push_error("Game check timed out")
	tree.quit(1)


func online(game, deadline, capture):
	var tree = game.get_tree()
	game.find_match()
	if capture:
		await shot(game, "matching", .6)
	if game.pools.size() < 2:
		push_error("No matchmaking pools")
		tree.quit(1)
		return
	game.search_match("quick")
	var last = -1
	var seat = ""
	var captured_queue = false
	while Time.get_ticks_msec() < deadline:
		await tree.create_timer(.13).timeout
		if game.last_error:
			push_error(game.last_error)
			tree.quit(1)
			return
		if game.state.is_empty():
			if capture and not captured_queue and game.world.phase == "LOBBY":
				captured_queue = true
				await shot(game, "queue", .24)
			continue
		var v = game.state
		if not v.get("matched", false) or v.players.size() != 3:
			break
		if v.rev == last or game.waiting:
			continue
		last = v.rev
		seat = v.me
		if game.reveal:
			game.reveal = false
			game.draw_match()
		if v.phase == "GAME_OVER":
			print("Online verdict for ", seat, " in ", v.code)
			game.theme_music.stop()
			game.theme_music.stream = null
			await tree.create_timer(1.75 if capture else .2).timeout
			tree.quit()
			return
		if not is_instance_valid(game.phase_clock):
			break
		if capture and v.phase == "DAY_DISCUSSION":
			await shot(game, "online", 2.2)
		game.command({"type": "next"})
	push_error("Online match failed for " + seat)
	tree.quit(1)


func shot(game, label, delay = 2.12):
	await game.get_tree().create_timer(delay).timeout
	await RenderingServer.frame_post_draw
	var dir = ProjectSettings.globalize_path("res://exports")
	if game.private_host != "" and not OS.has_feature("editor"):
		dir = OS.get_executable_path().get_base_dir().get_base_dir()
	game.get_viewport().get_texture().get_image().save_png(dir.path_join(label + ".png"))
