"""Generate multi-size Windows .ico asset for Workforce360 Agent."""

from pathlib import Path
from PIL import Image, ImageDraw


def generate_icon(output_path: Path) -> None:
    size = 256
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    # Dark charcoal rounded badge with purple accent border and emerald status dot
    draw.rounded_rectangle([12, 12, 244, 244], radius=48, fill=(24, 24, 27, 255), outline=(139, 92, 246, 255), width=14)
    # Stylized geometric "W" emblem bars in crisp white/violet
    draw.polygon([(58, 78), (82, 78), (104, 158), (128, 92), (152, 158), (174, 78), (198, 78), (164, 186), (140, 186), (128, 140), (116, 186), (92, 186)], fill=(244, 244, 245, 255))
    draw.ellipse([186, 174, 222, 210], fill=(16, 185, 129, 255))

    output_path.parent.mkdir(parents=True, exist_ok=True)
    img.save(output_path, format="ICO", sizes=[(16, 16), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)])


if __name__ == "__main__":
    root = Path(__file__).resolve().parents[1]
    generate_icon(root / "assets" / "workforce360.ico")
