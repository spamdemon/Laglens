--!strict
-- Reports this live server's players, frame rate and ping to a memory store
-- the Kakusei app reads (Roblox → Game → Live servers). Each report expires
-- on its own, so servers that stop reporting disappear from the list.

local MemoryStoreService = game:GetService("MemoryStoreService")
local Players = game:GetService("Players")
local RunService = game:GetService("RunService")

local Config = require(script.Parent.Config)

local ServerStats = {}

ServerStats.MAP_NAME = "KakuseiServers"

local clientFps: { [Player]: number } = {}
local started = os.time()

-- Called with each player's average frame rate (already validated).
function ServerStats.reportClient(player: Player, fps: number)
	clientFps[player] = fps
end

local function average(values: { number }): number?
	if #values == 0 then
		return nil
	end
	local sum = 0
	for _, v in values do
		sum += v
	end
	return sum / #values
end

local function round(x: number?, places: number): number?
	if x == nil then
		return nil
	end
	local m = 10 ^ places
	return math.floor(x * m + 0.5) / m
end

export type Report = {
	jobId: string,
	players: number,
	maxPlayers: number,
	serverFps: number?,
	avgPingMs: number?,
	avgClientFps: number?,
	uptime: number,
	placeVersion: number,
}

-- The report itself, from measured numbers (so it can be tested).
function ServerStats.report(
	jobId: string,
	players: number,
	maxPlayers: number,
	frames: number,
	seconds: number,
	pingsMs: { number },
	fps: { number },
	uptime: number,
	placeVersion: number
): Report
	return {
		jobId = jobId,
		players = players,
		maxPlayers = maxPlayers,
		serverFps = if seconds > 0 then round(math.min(frames / seconds, 60), 1) else nil,
		avgPingMs = round(average(pingsMs), 0),
		avgClientFps = round(average(fps), 0),
		uptime = uptime,
		placeVersion = placeVersion,
	}
end

function ServerStats.start()
	if RunService:IsStudio() or game.JobId == "" then
		return -- only live servers report
	end
	local map = MemoryStoreService:GetSortedMap(ServerStats.MAP_NAME)
	local interval = math.max(10, Config.statsEverySeconds)

	local frames = 0
	RunService.Heartbeat:Connect(function()
		frames += 1
	end)

	Players.PlayerRemoving:Connect(function(player)
		clientFps[player] = nil
	end)

	task.spawn(function()
		local last = os.clock()
		while true do
			task.wait(interval)
			local now = os.clock()
			local pings: { number } = {}
			local fps: { number } = {}
			for _, player in Players:GetPlayers() do
				local ok, ping = pcall(function()
					return player:GetNetworkPing()
				end)
				if ok and typeof(ping) == "number" then
					table.insert(pings, ping * 1000)
				end
				local f = clientFps[player]
				if f then
					table.insert(fps, f)
				end
			end
			local report = ServerStats.report(
				game.JobId,
				#Players:GetPlayers(),
				Players.MaxPlayers,
				frames,
				now - last,
				pings,
				fps,
				os.time() - started,
				game.PlaceVersion
			)
			frames, last = 0, now
			pcall(function()
				map:SetAsync(game.JobId, report, interval * 3)
			end)
		end
	end)

	game:BindToClose(function()
		pcall(function()
			map:RemoveAsync(game.JobId)
		end)
	end)
end

return ServerStats
