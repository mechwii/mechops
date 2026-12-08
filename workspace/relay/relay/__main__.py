"""Point d'entrée : python -m relay"""

from relay import create_app
from relay.config import Settings


def main() -> None:
    settings = Settings.from_env()
    app = create_app(settings)
    # Serveur de développement de Flask : suffisant en local, remplacé par gunicorn en production
    app.run(host="0.0.0.0", port=settings.port)


if __name__ == "__main__":
    main()
