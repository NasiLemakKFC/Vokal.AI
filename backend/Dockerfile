FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    WHISPER_DEVICE=cpu \
    PRELOAD_MODEL=1 \
    PORT=8000

# ffmpeg is required to convert browser .webm / .mp4 audio to 16 kHz mono WAV
RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg libsndfile1 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY main.py speech_module.py convert_malaysian_whisper.py ./
# Optional: if you bake models/malaysian-whisper-small-v3-ct2 into the build context,
# copy it here; otherwise mount a persistent volume at /app/models or set WHISPER_MODEL=small.
COPY models ./models

EXPOSE 8000

CMD ["sh", "-c", "uvicorn main:app --host 0.0.0.0 --port ${PORT:-8000}"]
