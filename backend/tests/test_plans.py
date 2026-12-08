import io

from PIL import Image, ImageDraw

from app.plans import detect_walls
from test_api import env, remote  # noqa: F401  (fixture reuse)


def plan_png() -> bytes:
    """800×600 plan: a 10 px outer wall, a partition with a doorway, and thin dimension lines."""
    image = Image.new('L', (800, 600), 255)
    draw = ImageDraw.Draw(image)
    draw.rectangle([50, 50, 750, 550], outline=0, width=10)
    draw.rectangle([395, 55, 404, 250], fill=0)
    draw.rectangle([395, 310, 404, 545], fill=0)
    draw.line([50, 580, 750, 580], fill=0, width=1)
    draw.line([20, 50, 20, 550], fill=0, width=1)
    draw.text((300, 300), 'LIVING 4.2 x 3.6', fill=0)
    out = io.BytesIO()
    image.save(out, 'PNG')
    return out.getvalue()


def test_detects_thick_walls_and_doorways():
    result = detect_walls(plan_png())
    assert result['width'] == 800 and result['height'] == 600
    horizontal = [s for s in result['segments'] if s[1] == s[3]]
    vertical = [s for s in result['segments'] if s[0] == s[2]]
    assert len(horizontal) == 2, horizontal
    assert len(vertical) == 3, vertical
    assert all(4 <= s[4] <= 16 for s in result['segments'])
    assert not any(abs(s[1] - 580) < 5 for s in horizontal), 'thin dimension lines are ignored'
    partition = min(vertical, key=lambda s: abs(s[0] - 400))
    assert abs(partition[0] - 400) < 3
    assert any(abs(d[0] - 400) < 4 and abs(d[1] - 280) < 8 for d in result['doors']), result['doors']


def test_detects_walls_in_pure_black_and_white_plans():
    image = Image.new('L', (1000, 700), 255)
    draw = ImageDraw.Draw(image)
    draw.rectangle([60, 60, 940, 640], outline=0, width=12)
    draw.rectangle([494, 66, 505, 316], fill=0)
    draw.rectangle([494, 400, 505, 634], fill=0)
    out = io.BytesIO()
    image.save(out, 'PNG')
    result = detect_walls(out.getvalue())
    assert len(result['segments']) == 5
    assert len(result['doors']) == 1


def test_endpoint_validates_and_traces(env):  # noqa: F811
    client, app, _ = env
    visitor = remote(app)
    assert visitor.post('/api/plans/detect', content=b'not an image', headers={'content-type': 'image/png'}).status_code == 400
    assert visitor.post('/api/plans/detect', content=b'x', headers={'content-type': 'text/plain'}).status_code == 415
    response = visitor.post('/api/plans/detect', content=plan_png(), headers={'content-type': 'image/png'})
    assert response.status_code == 200
    assert len(response.json()['segments']) >= 5
