"""Métriques Prometheus. Définies une seule fois par processus, au niveau du module."""

from prometheus_client import Counter, Histogram

REQUESTS = Counter(
    "relay_http_requests_total",
    "Nombre de requêtes HTTP traitées",
    ["method", "endpoint", "status"],
)
LATENCY = Histogram(
    "relay_http_request_duration_seconds",
    "Durée de traitement des requêtes HTTP en secondes",
    ["method", "endpoint"],
)
