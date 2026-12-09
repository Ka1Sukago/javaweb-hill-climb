"""
把豆包生成的素材处理成游戏可用的透明 PNG。

做法：
1. 缩到 512 宽，按"接近纯白"建二值图，从四边做 BFS，只把和边界连通的白色当背景
   （这样车灯、白色高光这类被包围的白色不会被误删）
2. 前景里只保留面积最大的连通域 —— 顺便丢掉右下角"豆包 AI 生成"的水印
3. mask 放大回原尺寸、收缩 1px 去掉白边，裁切、缩放、保存
"""
import os
from collections import deque

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
# 素材源目录：默认取项目同级的 jeep 文件夹，也可以用环境变量 ART_SRC 指定
SRC = os.environ.get("ART_SRC") or os.path.join(os.path.dirname(BASE), "jeep")
OUT = os.path.join(BASE, "src", "main", "resources", "static", "assets")
WORK = 512


def binary_arrays(path):
    image = Image.open(path).convert("RGBA")
    ratio = WORK / image.width
    small = image.resize((WORK, max(1, round(image.height * ratio))), Image.LANCZOS)
    arr = np.array(small).astype(np.int16)
    whiteish = (arr[:, :, 0] > 238) & (arr[:, :, 1] > 238) & (arr[:, :, 2] > 238)
    return image, whiteish


def flood_background(whiteish):
    """从四边出发，把和边界连通的白色标成背景。"""
    h, w = whiteish.shape
    bg = np.zeros((h, w), bool)
    queue = deque()

    def push(y, x):
        if 0 <= y < h and 0 <= x < w and whiteish[y, x] and not bg[y, x]:
            bg[y, x] = True
            queue.append((y, x))

    for x in range(w):
        push(0, x)
        push(h - 1, x)
    for y in range(h):
        push(y, 0)
        push(y, w - 1)
    while queue:
        y, x = queue.popleft()
        push(y + 1, x)
        push(y - 1, x)
        push(y, x + 1)
        push(y, x - 1)
    return bg


def largest_component(mask):
    h, w = mask.shape
    visited = np.zeros((h, w), bool)
    best = []
    for y in range(h):
        for x in range(w):
            if not mask[y, x] or visited[y, x]:
                continue
            queue = deque([(y, x)])
            visited[y, x] = True
            points = []
            while queue:
                cy, cx = queue.popleft()
                points.append((cy, cx))
                for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                    ny, nx = cy + dy, cx + dx
                    if 0 <= ny < h and 0 <= nx < w and mask[ny, nx] and not visited[ny, nx]:
                        visited[ny, nx] = True
                        queue.append((ny, nx))
            if len(points) > len(best):
                best = points
    keep = np.zeros((h, w), bool)
    for y, x in best:
        keep[y, x] = True
    return keep


def cutout(path, padding=6):
    image = Image.open(path).convert("RGBA")
    rgba = np.array(image)
    alpha = rgba[:, :, 3]
    height, width = alpha.shape

    if (alpha < 10).mean() > 0.15:
        # 透明背景：取较实的前景，再用最大连通域去掉阴影/水印
        fg = alpha > 160
        small = Image.fromarray((fg * 255).astype(np.uint8)).resize(
            (512, max(1, round(512 * height / width))), Image.NEAREST)
        keep = largest_component(np.array(small) > 127)
        keep = np.array(Image.fromarray((keep * 255).astype(np.uint8)).resize(
            (width, height), Image.NEAREST)) > 127
        fg = fg & keep
        out_alpha = np.where(fg, alpha, 0).astype(np.uint8)
    else:
        # 白底：直接按"接近纯白"判定，不做连通
        # （挡风玻璃这类被车架包住的白块也要一起去掉）
        _image, whiteish = binary_arrays(path)
        keep = largest_component(~whiteish)
        fg = np.array(Image.fromarray((keep * 255).astype(np.uint8)).resize(
            (width, height), Image.NEAREST)) > 127
        fg = np.array(Image.fromarray((fg * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(3))) > 127
        out_alpha = np.where(fg, alpha, 0).astype(np.uint8)

    ys, xs = np.where(fg)
    box = (max(0, xs.min() - padding), max(0, ys.min() - padding),
           min(width, xs.max() + 1 + padding), min(height, ys.max() + 1 + padding))
    out = image.copy()
    out.putalpha(Image.fromarray(out_alpha))
    return out.crop(box)


def save(img, name, max_width):
    if img.width > max_width:
        ratio = max_width / img.width
        img = img.resize((max_width, max(1, round(img.height * ratio))), Image.LANCZOS)
    img.save(os.path.join(OUT, name))
    return img


print("=== 车辆 ===")
vehicles = {
    "生成登山赛车车辆图片.png": ("jeep-body.png", 640),
    "生成登山赛车车辆图片 (10).png": ("truck-body.png", 640),
    "生成登山赛车车辆图片 (9).png": ("bike-body.png", 640),
}
for src, (dst, width) in vehicles.items():
    img = cutout(os.path.join(SRC, src))
    saved = save(img, dst, width)
    print(f"{dst:16s} 裁切 {img.size} -> 保存 {saved.size}")

print("=== 零件 ===")
parts = {
    "生成登山赛车车辆图片 (2).png": ("wheel.png", 256),
    "生成登山赛车车辆图片 (11).png": ("wheel-truck.png", 256),
    "生成登山赛车车辆图片 (4).png": ("coin.png", 128),
    "生成登山赛车车辆图片 (3).png": ("fuel.png", 128),
}
for src, (dst, width) in parts.items():
    img = cutout(os.path.join(SRC, src), padding=2)
    saved = save(img, dst, width)
    print(f"{dst:16s} 裁切 {img.size} -> 保存 {saved.size}")

print("=== 地表 ===")


def make_seamless(img):
    """把一张纹理做成可无缝平铺：用偏移后的图在四周混合。"""
    w, h = img.size
    offset = ImageChops.offset(img, w // 2, h // 2)
    mask = Image.new("L", (w, h))
    px = mask.load()
    for y in range(h):
        for x in range(w):
            dx = abs(x - w / 2) / (w / 2)
            dy = abs(y - h / 2) / (h / 2)
            v = max(dx, dy)
            px[x, y] = int(255 * max(0.0, min(1.0, (v - 0.45) / 0.55)))
    return Image.composite(offset, img, mask)


def ground(src_name, out_name, gain=1.12, bias=8, resolution=512):
    img = Image.open(os.path.join(SRC, src_name)).convert("RGB")
    side = min(img.size)
    img = img.crop(((img.width - side) // 2, (img.height - side) // 2,
                    (img.width + side) // 2, (img.height + side) // 2)).resize((resolution, resolution), Image.LANCZOS)
    img = make_seamless(img).point(lambda v: max(0, min(255, int(v * gain + bias))))
    img.save(os.path.join(OUT, out_name))
    print(out_name, img.size)


ground("生成登山赛车车辆图片 (6).png", "terrain-ground.png")
ground("生成登山赛车车辆图片 (7).png", "terrain-desert.png", gain=1.0, bias=0)
ground("生成登山赛车车辆图片 (8).png", "terrain-moon.png", gain=1.0, bias=-6)

# ---------------------------------------------------------------
# 草皮和云：用代码画，避免仓库里留下第三方素材
# ---------------------------------------------------------------
print("=== 程序化草皮 / 云 ===")
import math
import random

rng = random.Random(20240)
W, H = 1024, 64
grass = Image.new("RGBA", (W, H), (0, 0, 0, 0))
px = grass.load()
for x in range(W):
    top = 15 + int(3 * math.sin(x * 0.045) + 2 * math.sin(x * 0.17 + 1.3) + rng.uniform(-3, 3))
    for y in range(max(0, top), H):
        t = y / H
        r = int(124 - 62 * t)
        g = int(206 - 78 * t)
        b = int(74 - 34 * t)
        if rng.random() < 0.10:          # 草皮的颗粒感
            r = max(0, r - 34)
            g = max(0, g - 32)
            b = max(0, b - 18)
        elif rng.random() < 0.08:
            r = min(255, r + 26)
            g = min(255, g + 26)
            b = min(255, b + 16)
        px[x, y] = (r, g, b, 255)
grass.save(os.path.join(OUT, "terrain-surface.png"))
print("terrain-surface.png", grass.size)

cloud = Image.new("RGBA", (512, 256), (0, 0, 0, 0))
draw = ImageDraw.Draw(cloud)
for (cx, cy, rx, ry) in [(150, 155, 110, 52), (250, 132, 92, 58), (345, 152, 100, 48), (235, 176, 150, 44)]:
    draw.ellipse([cx - rx, cy - ry, cx + rx, cy + ry], fill=(255, 255, 255, 235))
cloud = cloud.filter(ImageFilter.GaussianBlur(12))
cloud.save(os.path.join(OUT, "cloud.png"))
print("cloud.png", cloud.size)

# ---------------------------------------------------------------
# 车库缩略图：把轮子合成到车身上，别让摩托车在车库里"没轮子"
# ---------------------------------------------------------------
print("=== 车库缩略图 ===")
wheel_img = Image.open(os.path.join(OUT, "wheel.png")).convert("RGBA")


def thumbnail(body_name, out_name, wheels):
    body = Image.open(os.path.join(OUT, body_name)).convert("RGBA")
    canvas = Image.new("RGBA", body.size, (0, 0, 0, 0))
    for (cx, cy, r) in wheels:
        d = max(8, int(r * 2))
        canvas.alpha_composite(wheel_img.resize((d, d), Image.LANCZOS), (int(cx - r), int(cy - r)))
    canvas.alpha_composite(body, (0, 0))
    canvas.save(os.path.join(OUT, out_name))
    print(out_name, canvas.size)


thumbnail("jeep-body.png", "thumb-jeep.png", [(123, 296, 64), (515, 296, 64)])
thumbnail("bike-body.png", "thumb-bike.png", [(95, 337, 96), (590, 340, 96)])
wheel_img = Image.open(os.path.join(OUT, "wheel-truck.png")).convert("RGBA")
thumbnail("truck-body.png", "thumb-truck.png", [(135, 243, 84), (498, 243, 84)])
