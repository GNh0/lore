import hashlib
import json
import sys


def main() -> None:
    data = sys.stdin.buffer.read()
    if not data:
        sys.exit(2)
    digest = hashlib.blake2b(data, digest_size=8).hexdigest()
    print(json.dumps({"phash": digest}))


if __name__ == "__main__":
    main()
