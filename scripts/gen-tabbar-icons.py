"""生成小程序 tabBar 图标（8 个 PNG：首页/我的 × 常态/选中 × 普通/2x）。

为什么自己画而不是装图标库：
1. tabBar 图标是**小程序硬性要求**（`iconPath` 必须指向本地图片，不支持字体图标、
   不支持 SVG、不支持网络图），所以无论如何都得有 PNG 文件；
2. 只为一个 tabBar 引入整套图标包（几十 MB、上千个图标）不划算；
3. 图标形状极简（房子 / 人像），用 Pillow 画几十行就够，且**参数可控** ——
   颜色直接对齐 `base.scss` 的设计令牌，改主题色时改这个脚本重跑即可。

用法：python gen-tabbar-icons.py
输出：src/static/tabbar/*.png
"""

from pathlib import Path

from PIL import Image, ImageDraw

# 颜色对齐 src/assets/base.scss 的设计令牌
GRAY = (153, 153, 153)  # --color-text-3
BLUE = (32, 128, 247)  # --color-main

# 小程序 tabBar 推荐 81x81（会按设备缩放）
SIZE = 81
# 本脚本放在 <项目根>/scripts/ 下，所以要往上两级才是项目根
PROJECT_ROOT = Path(__file__).resolve().parent.parent
OUT = PROJECT_ROOT / "src" / "static" / "tabbar"


def draw_home(draw: ImageDraw.ImageDraw, color, w: int, h: int) -> None:
    """房子：三角屋顶 + 方形屋身 + 门洞（镂空，靠背景色透出）。"""
    cx = w / 2
    # 屋顶
    roof_apex = (cx, h * 0.12)
    roof_left = (w * 0.10, h * 0.46)
    roof_right = (w * 0.90, h * 0.46)
    draw.polygon([roof_apex, roof_left, roof_right], fill=color)
    # 屋身
    draw.rounded_rectangle(
        [w * 0.20, h * 0.44, w * 0.80, h * 0.88],
        radius=int(w * 0.05),
        fill=color,
    )
    # 门洞：用"擦除"的方式挖空，避免依赖背景色（tabBar 背景可能是白色或浅灰）
    draw.rectangle([w * 0.43, h * 0.62, w * 0.57, h * 0.88], fill=(0, 0, 0, 0))


def draw_user(draw: ImageDraw.ImageDraw, color, w: int, h: int) -> None:
    """人像：圆形头 + 肩部弧形。"""
    cx = w / 2
    # 头
    head_r = w * 0.18
    head_cy = h * 0.32
    draw.ellipse(
        [cx - head_r, head_cy - head_r, cx + head_r, head_cy + head_r],
        fill=color,
    )
    # 肩：一个圆角矩形，底部裁掉（用较大的圆角做出肩线）
    draw.rounded_rectangle(
        [w * 0.18, h * 0.56, w * 0.82, h * 1.02],
        radius=int(w * 0.32),
        fill=color,
    )


ICONS = {"home": draw_home, "user": draw_user}


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    count = 0
    for name, painter in ICONS.items():
        for state, color in (("", GRAY), ("-active", BLUE)):
            img = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
            painter(ImageDraw.Draw(img), color, SIZE, SIZE)
            path = OUT / f"{name}{state}.png"
            img.save(path)
            count += 1
            print(f"  {path.name}  {path.stat().st_size} B")
    print(f"共生成 {count} 个图标 → {OUT}")


if __name__ == "__main__":
    main()
