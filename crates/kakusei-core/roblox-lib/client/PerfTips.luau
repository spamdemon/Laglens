--!strict
-- Helps players whose game runs slowly. It measures the frame rate, sends
-- the average to the server (for the Kakusei app's live-server list) and,
-- when it stays low, offers "Smooth mode": shadows, particles, trails and
-- screen effects turned off on this player's screen only. Players can switch
-- it back off any time with the button it leaves in the corner.

local Lighting = game:GetService("Lighting")
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")

local PerfTips = {}

-- Don't judge the frame rate while the game is still loading.
local SETTLE_SECONDS = 20
-- How many low seconds (net) before offering Smooth mode.
local LOW_SECONDS = 15

local EFFECTS = { "ParticleEmitter", "Trail", "Beam", "Fire", "Smoke", "Sparkles" }
local SCREEN_EFFECTS = { "BloomEffect", "BlurEffect", "SunRaysEffect", "DepthOfFieldEffect" }

-- ------------------------------------------------------------ deciding

export type Tracker = { lowSeconds: number, offered: boolean }

function PerfTips.newTracker(): Tracker
	return { lowSeconds = 0, offered = false }
end

-- Called once a second with that second's frame rate. Returns true once,
-- when it's time to offer Smooth mode. Good seconds count down twice as
-- fast, so a short dip doesn't trigger it.
function PerfTips.step(t: Tracker, fps: number, lowFps: number): boolean
	if t.offered then
		return false
	end
	if fps < lowFps then
		t.lowSeconds += 1
	else
		t.lowSeconds = math.max(0, t.lowSeconds - 2)
	end
	if t.lowSeconds >= LOW_SECONDS then
		t.offered = true
		return true
	end
	return false
end

-- ------------------------------------------------------------ smooth mode

local smooth = false
local saved: { [Instance]: boolean } = setmetatable({}, { __mode = "k" }) :: any
local savedShadows: boolean? = nil
local watcher: RBXScriptConnection? = nil
local changed: { (boolean) -> () } = {}

local function isOneOf(inst: Instance, classes: { string }): boolean
	for _, c in classes do
		if inst:IsA(c) then
			return true
		end
	end
	return false
end

local function quiet(inst: Instance)
	if saved[inst] == nil and isOneOf(inst, EFFECTS) then
		local effect = inst :: any
		saved[inst] = effect.Enabled
		effect.Enabled = false
	end
end

function PerfTips.isSmooth(): boolean
	return smooth
end

function PerfTips.setSmooth(on: boolean)
	if on == smooth then
		return
	end
	smooth = on
	if on then
		savedShadows = Lighting.GlobalShadows
		Lighting.GlobalShadows = false
		for _, inst in Lighting:GetChildren() do
			if isOneOf(inst, SCREEN_EFFECTS) then
				local effect = inst :: any
				saved[inst] = effect.Enabled
				effect.Enabled = false
			end
		end
		for _, inst in workspace:GetDescendants() do
			quiet(inst)
		end
		watcher = workspace.DescendantAdded:Connect(quiet)
	else
		local w = watcher
		if w then
			w:Disconnect()
			watcher = nil
		end
		if savedShadows ~= nil then
			Lighting.GlobalShadows = savedShadows
		end
		for inst, was in saved do
			if inst.Parent then
				(inst :: any).Enabled = was
			end
		end
		table.clear(saved)
	end
	for _, f in changed do
		task.spawn(f, on)
	end
end

-- ------------------------------------------------------------ on screen

local function button(text: string, primary: boolean): TextButton
	local b = Instance.new("TextButton")
	b.AutoButtonColor = true
	b.Size = UDim2.new(0, 0, 0, 30)
	b.AutomaticSize = Enum.AutomaticSize.X
	b.BackgroundColor3 = if primary then Color3.fromRGB(255, 99, 99) else Color3.fromRGB(48, 52, 64)
	b.TextColor3 = Color3.new(1, 1, 1)
	b.Font = Enum.Font.GothamBold
	b.TextSize = 14
	b.Text = text
	local corner = Instance.new("UICorner")
	corner.CornerRadius = UDim.new(0, 8)
	corner.Parent = b
	local padding = Instance.new("UIPadding")
	padding.PaddingLeft = UDim.new(0, 12)
	padding.PaddingRight = UDim.new(0, 12)
	padding.Parent = b
	return b
end

local function makeGui(): (ScreenGui, Frame, TextButton)
	local gui = Instance.new("ScreenGui")
	gui.Name = "KakuseiSmoothMode"
	gui.ResetOnSpawn = false
	gui.DisplayOrder = 40

	local card = Instance.new("Frame")
	card.Name = "Offer"
	card.Visible = false
	card.AnchorPoint = Vector2.new(0, 1)
	card.Position = UDim2.new(0, 16, 1, -16)
	card.Size = UDim2.new(0, 320, 0, 0)
	card.AutomaticSize = Enum.AutomaticSize.Y
	card.BackgroundColor3 = Color3.fromRGB(18, 20, 28)
	card.BackgroundTransparency = 0.05
	card.Parent = gui
	local corner = Instance.new("UICorner")
	corner.CornerRadius = UDim.new(0, 10)
	corner.Parent = card
	local padding = Instance.new("UIPadding")
	padding.PaddingTop = UDim.new(0, 12)
	padding.PaddingBottom = UDim.new(0, 12)
	padding.PaddingLeft = UDim.new(0, 14)
	padding.PaddingRight = UDim.new(0, 14)
	padding.Parent = card
	local layout = Instance.new("UIListLayout")
	layout.SortOrder = Enum.SortOrder.LayoutOrder
	layout.Padding = UDim.new(0, 8)
	layout.Parent = card

	local text = Instance.new("TextLabel")
	text.BackgroundTransparency = 1
	text.Size = UDim2.new(1, 0, 0, 0)
	text.AutomaticSize = Enum.AutomaticSize.Y
	text.TextWrapped = true
	text.TextXAlignment = Enum.TextXAlignment.Left
	text.Font = Enum.Font.GothamMedium
	text.TextSize = 15
	text.TextColor3 = Color3.new(1, 1, 1)
	text.Text = "The game is running slowly on this device. Turn on Smooth mode? It hides shadows and effects on your screen only."
	text.LayoutOrder = 1
	text.Parent = card

	local row = Instance.new("Frame")
	row.BackgroundTransparency = 1
	row.Size = UDim2.new(1, 0, 0, 30)
	row.LayoutOrder = 2
	row.Parent = card
	local rowLayout = Instance.new("UIListLayout")
	rowLayout.FillDirection = Enum.FillDirection.Horizontal
	rowLayout.Padding = UDim.new(0, 8)
	rowLayout.Parent = row

	local yes = button("Turn on", true)
	yes.Parent = row
	local no = button("No thanks", false)
	no.Parent = row
	yes.Activated:Connect(function()
		card.Visible = false
		PerfTips.setSmooth(true)
	end)
	no.Activated:Connect(function()
		card.Visible = false
	end)

	local toggle = button("Smooth mode: off", false)
	toggle.Name = "Toggle"
	toggle.Visible = false
	toggle.AnchorPoint = Vector2.new(0, 1)
	toggle.Position = UDim2.new(0, 16, 1, -16)
	toggle.TextSize = 12
	toggle.Parent = gui
	toggle.Activated:Connect(function()
		PerfTips.setSmooth(not smooth)
	end)

	return gui, card, toggle
end

function PerfTips.start()
	local remotes = ReplicatedStorage:WaitForChild("KakuseiRemotes", 30)
	if not remotes then
		return
	end
	local lagHelp = remotes:GetAttribute("LagHelp") ~= false
	local lowFps = remotes:GetAttribute("LowFps")
	local threshold = if typeof(lowFps) == "number" and lowFps > 0 and lowFps < 240 then lowFps else 30
	local every = remotes:GetAttribute("StatsEverySeconds")
	local reportEvery = if typeof(every) == "number" and every >= 10 then every else 30
	local perf = remotes:FindFirstChild("Perf")

	local gui, card, toggle = makeGui()
	gui.Parent = Players.LocalPlayer:WaitForChild("PlayerGui")
	table.insert(changed, function(on)
		toggle.Text = if on then "Smooth mode: on" else "Smooth mode: off"
		toggle.Visible = true
	end)

	local frames = 0
	RunService.RenderStepped:Connect(function()
		frames += 1
	end)

	local tracker = PerfTips.newTracker()
	local joined = os.clock()
	local last = os.clock()
	local sum, count, lastReport = 0, 0, os.clock()
	while true do
		task.wait(1)
		local now = os.clock()
		local fps = frames / math.max(now - last, 0.001)
		frames, last = 0, now
		if now - joined >= SETTLE_SECONDS then
			sum += fps
			count += 1
			if lagHelp and not smooth and PerfTips.step(tracker, fps, threshold) then
				card.Visible = true
			end
		end
		if count > 0 and now - lastReport >= reportEvery then
			if perf and perf:IsA("RemoteEvent") then
				perf:FireServer(math.floor(sum / count + 0.5))
			end
			sum, count, lastReport = 0, 0, now
		end
	end
end

return PerfTips
