"""Run locally with Python 3, FFmpeg (libx264, librsvg) and FFprobe installed."""
import importlib.util
from pathlib import Path
import subprocess
import tempfile
import unittest

spec = importlib.util.spec_from_file_location("renderer", Path(__file__).with_name("render-highlight.py"))
renderer = importlib.util.module_from_spec(spec)
spec.loader.exec_module(renderer)

class HighlightRenderTests(unittest.TestCase):
    def test_real_synthetic_video(self):
        with tempfile.TemporaryDirectory() as root:
            source, result = Path(root)/"source.mp4", Path(root)/"export.mp4"
            subprocess.run(["ffmpeg","-v","error","-f","lavfi","-i","color=c=blue:s=320x240:r=30:d=1","-c:v","libx264","-threads","1",str(source)],check=True)
            original = source.read_bytes()
            renderer.render(source,result)
            self.assertEqual(source.read_bytes(),original)
            self.assertTrue(result.is_file())
            self.assertAlmostEqual(renderer.finite_duration(renderer.probe(result)),3,delta=.35)
            with self.assertRaises(ValueError):
                renderer.render(source,result)
    def test_invalid_input_never_publishes(self):
        with tempfile.TemporaryDirectory() as root:
            source,result = Path(root)/"source.mp4",Path(root)/"export.mp4"
            source.write_bytes(b"not a video")
            with self.assertRaises(subprocess.CalledProcessError):
                renderer.render(source,result)
            self.assertFalse(result.exists())

if __name__ == "__main__":
    unittest.main()
