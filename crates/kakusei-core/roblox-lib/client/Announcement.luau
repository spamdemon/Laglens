--!strict
-- Shows announcements (from the Kakusei app or ;announce) as a banner at the
-- top of the screen, one at a time, and short notices for admins (like the
-- result of a command).

local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local TweenService = game:GetService("TweenService")

local Announcement = {}

local ACCENT = Color3.fromRGB(255, 99, 99)
local MAX_QUEUE = 5
local HIDDEN = UDim2.new(0.5, 0, 0, -160)
local SHOWN = UDim2.new(0.5, 0, 0, 12)

type Item = { text: string, from: string?, seconds: number, small: boolean }

local queue: { Item } = {}
local running = false
local gui: ScreenGui? = nil

-- Seconds to show a banner for: the game's setting if it's sensible, else 8.
function Announcement.seconds(setting: unknown): number
	if typeof(setting) == "number" and setting == setting and setting >= 2 and setting <= 30 then
		return setting
	end
	return 8
end

local function screen(): ScreenGui
	local existing = gui
	if existing and existing.Parent then
		return existing
	end
	local g = Instance.new("ScreenGui")
	g.Name = "KakuseiAnnouncements"
	g.ResetOnSpawn = false
	g.DisplayOrder = 50
	g.ZIndexBehavior = Enum.ZIndexBehavior.Sibling
	g.Parent = Players.LocalPlayer:WaitForChild("PlayerGui")
	gui = g
	return g
end

local function label(text: string, size: number, color: Color3, font: Enum.Font, order: number): TextLabel
	local l = Instance.new("TextLabel")
	l.BackgroundTransparency = 1
	l.Size = UDim2.new(1, 0, 0, 0)
	l.AutomaticSize = Enum.AutomaticSize.Y
	l.TextWrapped = true
	l.RichText = false -- the text is shown exactly as sent
	l.Font = font
	l.TextSize = size
	l.TextColor3 = color
	l.TextXAlignment = Enum.TextXAlignment.Left
	l.Text = text
	l.LayoutOrder = order
	return l
end

local function banner(item: Item): Frame
	local frame = Instance.new("Frame")
	frame.Name = "Banner"
	frame.AnchorPoint = Vector2.new(0.5, 0)
	frame.Position = HIDDEN
	frame.Size = UDim2.new(0.92, 0, 0, 0)
	frame.AutomaticSize = Enum.AutomaticSize.Y
	frame.BackgroundColor3 = Color3.fromRGB(18, 20, 28)
	frame.BackgroundTransparency = 0.08

	local corner = Instance.new("UICorner")
	corner.CornerRadius = UDim.new(0, 10)
	corner.Parent = frame

	local stroke = Instance.new("UIStroke")
	stroke.Color = if item.small then Color3.fromRGB(120, 130, 150) else ACCENT
	stroke.Thickness = 1.5
	stroke.Transparency = 0.25
	stroke.Parent = frame

	local limit = Instance.new("UISizeConstraint")
	limit.MaxSize = Vector2.new(if item.small then 420 else 560, math.huge)
	limit.Parent = frame

	local padding = Instance.new("UIPadding")
	padding.PaddingTop = UDim.new(0, 10)
	padding.PaddingBottom = UDim.new(0, 12)
	padding.PaddingLeft = UDim.new(0, 16)
	padding.PaddingRight = UDim.new(0, 16)
	padding.Parent = frame

	local layout = Instance.new("UIListLayout")
	layout.SortOrder = Enum.SortOrder.LayoutOrder
	layout.Padding = UDim.new(0, 2)
	layout.Parent = frame

	local from = item.from
	if from then
		label(string.upper(from), 13, ACCENT, Enum.Font.GothamBold, 1).Parent = frame
	end
	label(item.text, if item.small then 15 else 19, Color3.new(1, 1, 1), Enum.Font.GothamMedium, 2).Parent = frame
	return frame
end

local function run()
	running = true
	while #queue > 0 do
		local item = table.remove(queue, 1) :: Item
		local frame = banner(item)
		frame.Parent = screen()
		local slideIn = TweenService:Create(frame, TweenInfo.new(0.35, Enum.EasingStyle.Back, Enum.EasingDirection.Out), { Position = SHOWN })
		slideIn:Play()
		task.wait(item.seconds)
		local slideOut = TweenService:Create(frame, TweenInfo.new(0.25, Enum.EasingStyle.Quad, Enum.EasingDirection.In), { Position = HIDDEN })
		slideOut:Play()
		slideOut.Completed:Wait()
		frame:Destroy()
	end
	running = false
end

function Announcement.show(text: string, from: string?, seconds: number, small: boolean)
	if text == "" then
		return
	end
	if #queue >= MAX_QUEUE then
		table.remove(queue, 1)
	end
	table.insert(queue, { text = string.sub(text, 1, 600), from = from, seconds = seconds, small = small })
	if not running then
		task.spawn(run)
	end
end

function Announcement.start()
	local remotes = ReplicatedStorage:WaitForChild("KakuseiRemotes", 30)
	if not remotes then
		return -- the server part of the library isn't running
	end
	local seconds = Announcement.seconds(remotes:GetAttribute("AnnouncementSeconds"))
	local announce = remotes:WaitForChild("Announce", 10)
	if announce and announce:IsA("RemoteEvent") then
		announce.OnClientEvent:Connect(function(text: unknown, from: unknown)
			if typeof(text) == "string" then
				Announcement.show(text, if typeof(from) == "string" then from else nil, seconds, false)
			end
		end)
	end
	local notice = remotes:WaitForChild("Notice", 10)
	if notice and notice:IsA("RemoteEvent") then
		notice.OnClientEvent:Connect(function(text: unknown)
			if typeof(text) == "string" then
				Announcement.show(text, nil, 5, true)
			end
		end)
	end
end

return Announcement
