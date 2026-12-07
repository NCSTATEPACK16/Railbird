-- Builds art/src/dolly.aseprite from the cleaned key poses in art/clean/dolly/dolly_01..05.png.
--
--   aseprite -b --script-param root=<repo> --script packages/tools/art/aseprite/dolly-master.lua
--
-- Every pixel comes from the five key poses or from the edits below, and every colour is one of the 31
-- in art/palette/railbird.hex. The in-betweens are pixel edits of the key poses, not new drawings:
--   * a breathing bob: the whole bust 1 px lower, its bottom row still on the rail line;
--   * a two-frame blink: lids half down, then shut;
--   * clap: the clap pose and its bob, for a small bounce.
-- Tags are the pose names in packages/game/src/art/busts.ts (DEALER_POSES). The game makes them
-- sprite-local animations, so they need no character prefix.

local root = app.params.root
if not root or root == '' then error('pass --script-param root=<repo root>') end

local W, H = 96, 96
local pc = app.pixelColor

-- The locked palette, in file order. Edits below name colours by index (0-based) into this list.
local hex = {}
for line in io.lines(root .. '/art/palette/railbird.hex') do
  local h = line:match('^%s*#?(%x%x%x%x%x%x)%s*$')
  if h then hex[#hex + 1] = h:lower() end
end
if #hex ~= 31 then error('expected 31 palette colours, found ' .. #hex) end

local value, allowed = {}, {}
for i, h in ipairs(hex) do
  local r, g, b = tonumber(h:sub(1, 2), 16), tonumber(h:sub(3, 4), 16), tonumber(h:sub(5, 6), 16)
  value[i - 1] = pc.rgba(r, g, b, 255)
  allowed[value[i - 1]] = true
end

-- Named palette entries (index → hex).
local GREY = 1      -- cecdce
local RUST = 5      -- 9a3926
local LIP = 6       -- a25e4d
local SHADE = 10    -- ca795d, skin shadow
local SKIN = 13     -- f5ad7e
local INK = 24      -- 191526
local DARK = 26     -- 42162a, mouth interior
local WINE = 30     -- 692133

local function check(img, what)
  if img.width ~= W or img.height ~= H then
    error(what .. ' is ' .. img.width .. 'x' .. img.height .. ', not ' .. W .. 'x' .. H)
  end
  for it in img:pixels() do
    local v = it()
    local a = pc.rgbaA(v)
    if a ~= 0 and (a ~= 255 or not allowed[v]) then
      error(string.format('%s: pixel (%d, %d) is off the palette or has partial alpha', what, it.x, it.y))
    end
  end
end

local function loadPose(n)
  local path = string.format('%s/art/clean/dolly/dolly_%02d.png', root, n)
  local src = Image{ fromFile = path }
  if not src then error('cannot read ' .. path) end
  -- Copy into a known RGB image so every frame has the same spec.
  local img = Image(W, H, ColorMode.RGB)
  for it in src:pixels() do
    local v = it()
    if pc.rgbaA(v) == 0 then v = 0 end
    img:drawPixel(it.x, it.y, v)
  end
  check(img, path)
  return img
end

-- Paint a run of palette indices along row y from x0; false leaves a pixel alone.
local function row(img, y, x0, idx)
  for i = 1, #idx do
    if idx[i] ~= false then img:drawPixel(x0 + i - 1, y, value[idx[i]]) end
  end
end

-- The whole bust 1 px lower. The bottom row stays on the rail line (row 95 now shows old row 94);
-- the top row goes clear.
local function bob(img)
  local out = Image(W, H, ColorMode.RGB)
  for y = 0, H - 2 do
    for x = 0, W - 1 do out:drawPixel(x, y + 1, img:getPixel(x, y)) end
  end
  return out
end

-- Blink frames, drawn over the idle pose. Left eye: x 36-43, right eye: x 52-61, rows 29-33.
local function halfLids(img)
  -- The upper lid comes down one row over the top of each eye.
  row(img, 31, 37, { INK, INK, INK, INK, INK, INK })      -- x 37-42
  row(img, 31, 53, { INK, INK, INK, INK, INK, INK })      -- x 53-58
end

local function shutLids(img)
  -- Lid skin over each eye, with the lashes as one curved line along its bottom.
  row(img, 29, 36, { SHADE, SHADE, SHADE, SHADE, SHADE, SHADE, SHADE, SHADE })
  row(img, 30, 36, { SHADE, SKIN, SKIN, SKIN, SKIN, SKIN, SKIN, SHADE })
  row(img, 31, 36, { SHADE, SKIN, SKIN, SKIN, SKIN, SKIN, SKIN, SHADE })
  row(img, 32, 36, { INK, INK, SKIN, SKIN, SKIN, SKIN, INK, SKIN })
  row(img, 33, 36, { SHADE, SKIN, INK, INK, INK, INK, SHADE, SHADE })

  row(img, 29, 52, { SHADE, SHADE, SHADE, SHADE, SHADE, SHADE, SHADE, SHADE, SHADE, SHADE })
  row(img, 30, 52, { SHADE, SHADE, SKIN, SKIN, SKIN, SKIN, SKIN, SKIN, SKIN, SHADE })
  row(img, 31, 52, { SHADE, SKIN, SKIN, SKIN, SKIN, SKIN, SKIN, SKIN, SHADE, SHADE })
  row(img, 32, 52, { SKIN, INK, SKIN, SKIN, SKIN, SKIN, SKIN, INK, INK, SHADE })
  row(img, 33, 52, { SKIN, SKIN, INK, INK, INK, INK, INK, SHADE, SKIN, SKIN })
end

-- Frame 4 (push): the open smile was a flat 6-px white bar over a speckle of two near-blacks between brown
-- corners. Grey the end teeth so the bar rounds off, put one dark under the teeth, soften the corners, and
-- keep the rust lower lip it already had.
local function fixPushMouth(img)
  img:drawPixel(45, 44, value[GREY]); img:drawPixel(50, 44, value[GREY])
  row(img, 45, 43, { SHADE, WINE, DARK, DARK, DARK, DARK, DARK, WINE, SHADE })  -- x 43-51
  row(img, 46, 45, { SHADE, RUST, RUST, RUST, RUST, SHADE })                    -- x 45-50
end

local key = {}
for n = 1, 5 do key[n] = loadPose(n) end
local idle, deal, flip, push, clap = key[1], key[2], key[3], key[4], key[5]
fixPushMouth(push)

local half = Image(idle); halfLids(half)
local shut = Image(idle); shutLids(shut)

-- { tag, image, seconds }. Frames of one tag are consecutive; the idle loop is
-- rest, breathe, rest, breathe, blink (≈ 4.2 s), so she blinks about once every four seconds.
local frames = {
  { 'idle', idle, 1.2 },
  { 'idle', bob(idle), 0.8 },
  { 'idle', idle, 1.2 },
  { 'idle', bob(idle), 0.8 },
  { 'idle', half, 0.06 },
  { 'idle', shut, 0.12 },
  { 'deal', deal, 0.5 },
  { 'flip', flip, 0.5 },
  { 'push', push, 0.5 },
  { 'clap', clap, 0.2 },
  { 'clap', bob(clap), 0.2 },
}

local spr = Sprite(W, H, ColorMode.RGB)
local pal = Palette(#hex)
for i = 0, #hex - 1 do pal:setColor(i, value[i]) end
spr:setPalette(pal)
local layer = spr.layers[1]
layer.name = 'dolly'

for i, f in ipairs(frames) do
  if i > 1 then spr:newEmptyFrame(i) end
  check(f[2], 'frame ' .. i .. ' (' .. f[1] .. ')')
  spr:newCel(layer, i, f[2], Point(0, 0))
  spr.frames[i].duration = f[3]
end

local first = 1
for i = 1, #frames do
  if i == #frames or frames[i + 1][1] ~= frames[i][1] then
    local tag = spr:newTag(first, i)
    tag.name = frames[i][1]
    first = i + 1
  end
end

spr:saveAs(root .. '/art/src/dolly.aseprite')
print('wrote art/src/dolly.aseprite: ' .. #frames .. ' frames, ' .. #spr.tags .. ' tags')
