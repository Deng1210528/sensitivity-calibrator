from base64 import b64encode
from io import BytesIO
from pathlib import Path

from PIL import Image


work = Path(__file__).resolve().parent
output = work.parent / "outputs" / "灵敏度校准台.html"
with Image.open(work / "mouse.png") as original:
    encoded = BytesIO()
    original.convert("RGB").save(encoded, "WEBP", quality=87, method=6)
hero = "data:image/webp;base64," + b64encode(encoded.getvalue()).decode("ascii")

html = (work / "shell.html").read_text(encoding="utf-8")
css = (work / "style.css").read_text(encoding="utf-8").replace("__HERO__", hero)
html = html.replace("/*STYLES*/", css)
for part in ("model", "lab", "app", "optics", "feedback"):
    script = (work / f"{part}.js").read_text(encoding="utf-8")
    html = html.replace(f"/*{part.upper()}*/", script)
credit = """Cover image generated with OpenAI built-in ImageGen. Prompt: Use case: product-mockup. Wide 2:1 editorial studio photograph for a mouse sensitivity measurement console. One original, unbranded, graphite-black wireless esports mouse in extreme tactile detail, with a vivid acid-lime rubber scroll wheel and a fine matching highlight at its base. Three-quarter overhead side view, body angled diagonally from bottom-left heel toward top-right front, subtly suspended over dark graphite inky shadow. Center the entire mouse in the RIGHT half of the frame, fully in view with breathing room around its silhouette. The LEFT half is completely empty very dark charcoal, usable for a headline. Softbox rim on the knurled wheel, precision seams and matte polymer, handsome sculptural industrial design with a few subtle horizontal lime light trails extending toward the left from behind the mouse. Restrained monochrome, analytic studio atmosphere, no lettering, no branding, no numbers, no hands, no other objects."""
html = html.replace("</html>", "<!-- " + credit + " -->\n</html>")
output.write_text(html, encoding="utf-8")
print(f"{output.name}: {output.stat().st_size:,} bytes")
