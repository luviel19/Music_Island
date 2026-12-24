"""Restore the original optional Windows component using pinned public release hashes."""
from hashlib import sha256
from pathlib import Path
import shutil
import struct
import subprocess
import tempfile

URL = "https://github.com/luviel19/Music_Island/releases/download/v0.3.5/Music-Island-Setup-0.3.5.exe"
SETUP = "bde7d8e2fa2d894ce997cb506afac4275a8544c3588b1e4ef91011670aa0f498"
COMPONENT = "162ef8fe55dc7ec810dda662908f8e65ec36bd6da39cb87c3bd66184ab68f067"


def restore(setup, extractor="7z"):
    raw = Path(setup).read_bytes()
    if sha256(raw).hexdigest() != SETUP:
        raise ValueError("Unexpected 0.3.5 installer digest")
    start = raw.index(b"7z\xbc\xaf\x27\x1c")
    offset, size = struct.unpack_from("<QQ", raw, start + 12)
    with tempfile.TemporaryDirectory() as temp:
        archive = Path(temp, "app.7z")
        archive.write_bytes(raw[start:start + 32 + offset + size])
        subprocess.run([extractor, "e", str(archive), "-o" + temp, "-y",
                        "resources/bin/hysteria.exe"], check=True)
        helper = Path(temp, "hysteria.exe")
        if sha256(helper.read_bytes()).hexdigest() != COMPONENT:
            raise ValueError("Unexpected helper digest")
        Path("bin").mkdir(exist_ok=True)
        shutil.copyfile(helper, "bin/hysteria.exe")


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as tmp:
        setup = Path(tmp, "setup.exe")
        subprocess.run(["curl.exe", "--fail", "--location", "--retry", "3",
                        "--output", str(setup), URL], check=True)
        restore(setup)
