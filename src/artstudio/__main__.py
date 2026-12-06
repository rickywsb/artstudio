"""Run the development server: ``python -m artstudio [--port 8000]``."""
import argparse
import os

from .app import create_app


def main() -> None:
    parser = argparse.ArgumentParser(description="ArtStudio dev server")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=int(os.environ.get("PORT", 8000)))
    parser.add_argument("--data", default=None, help="data directory (default ./data or $ARTSTUDIO_DATA)")
    args = parser.parse_args()
    create_app(args.data).run(host=args.host, port=args.port, threaded=True)


if __name__ == "__main__":
    main()
