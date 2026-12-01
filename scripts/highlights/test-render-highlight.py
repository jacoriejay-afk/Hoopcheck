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

    def test_wordmark_and_end_card_are_burned_into_frames(self):
        with tempfile.TemporaryDirectory() as root:
            source, result = Path(root)/"source.mp4", Path(root)/"export.mp4"
            subprocess.run(["ffmpeg","-v","error","-f","lavfi","-i","color=c=blue:s=320x240:r=30:d=1","-c:v","libx264","-threads","1",str(source)],check=True)
            renderer.render(source,result)

            def bright_pixels(at, x, y, w, h):
                frame = subprocess.run(["ffmpeg","-v","error","-ss",str(at),"-i",str(result),"-frames:v","1","-vf",f"crop={w}:{h}:{x}:{y}","-pix_fmt","rgb24","-f","rawvideo","-threads","1","pipe:1"],check=True,capture_output=True).stdout
                self.assertEqual(len(frame), w*h*3)
                return sum(min(frame[i:i+3]) > 180 for i in range(0,len(frame),3))

            self.assertGreater(bright_pixels(.15,476,1188,220,60),100)
            self.assertGreater(bright_pixels(.75,476,1188,220,60),100)
            self.assertGreater(bright_pixels(1.5,100,570,520,140),500)
            self.assertGreater(bright_pixels(2.7,100,570,520,140),500)
            self.assertLess(bright_pixels(.75,0,1188,220,60),10)

    def test_audio_is_preserved_and_end_card_is_silent(self):
        with tempfile.TemporaryDirectory() as root:
            source, result = Path(root)/"source.mp4", Path(root)/"export.mp4"
            subprocess.run(["ffmpeg","-v","error","-f","lavfi","-i","color=c=blue:s=240x320:r=30:d=1","-f","lavfi","-i","sine=frequency=440:sample_rate=48000:duration=1","-c:v","libx264","-threads","1","-c:a","aac","-shortest",str(source)],check=True)
            renderer.render(source,result)
            def peak(at):
                import struct
                pcm = subprocess.run(["ffmpeg","-v","error","-ss",str(at),"-i",str(result),"-t","0.2","-vn","-ac","1","-ar","48000","-f","s16le","pipe:1"],check=True,capture_output=True).stdout
                self.assertGreater(len(pcm),1000)
                return max(abs(v[0]) for v in struct.iter_unpack("<h",pcm))
            self.assertGreater(peak(.2),100)
            self.assertLess(peak(1.7),20)


if __name__ == "__main__":
    unittest.main()
