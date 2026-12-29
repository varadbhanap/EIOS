FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    HF_HUB_DISABLE_TELEMETRY=1 \
    PORT=7860

# libgomp1 is required by LightGBM on Debian slim images
RUN apt-get update && apt-get install -y --no-install-recommends \
    libgomp1 \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

# Hugging Face Spaces runs containers as UID 1000
RUN useradd -m -u 1000 user
WORKDIR /app

COPY --chown=user:user requirements.txt /app/requirements.txt
RUN pip install --no-cache-dir -r requirements.txt huggingface_hub

# Copy backend source and tracked policy text files
COPY --chown=user:user agent.py analytics.py api.py main.py mcp_server.py start_hf.py /app/
COPY --chown=user:user docs/ /app/docs/

# Ensure runtime directories exist and are writable by UID 1000
RUN mkdir -p /app/data /app/models /app/docs /app/logs \
    && chown -R user:user /app

USER user
EXPOSE 7860

CMD ["python", "start_hf.py"]
