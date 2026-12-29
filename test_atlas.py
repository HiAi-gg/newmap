import tempfile, unittest, pathlib, contextlib, io
from atlas import pack, stage, digest, ROOT, LICENSES

class Packs(unittest.TestCase):
    def test_roundtrip(self):
        with tempfile.TemporaryDirectory() as tmp, contextlib.redirect_stdout(io.StringIO()):
            path = pathlib.Path(tmp)/"atlas.tar"
            out = path.with_name("data")
            pack(path, "preview")
            with self.assertRaises(ValueError):
                stage(path, "wrong", out)
            self.assertFalse(out.exists())
            checksum = digest(path.read_bytes())
            stage(path, checksum, out)
            for name in LICENSES:
                self.assertEqual((out/name).read_bytes(), (ROOT/"data"/name).read_bytes())
            with self.assertRaises(FileExistsError):
                stage(path, checksum, out)
