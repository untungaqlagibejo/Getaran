FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
RUN pip install --no-cache-dir requests==2.32.5
COPY . .
RUN python -m py_compile music_story_render.py railway_music_story_worker.py
CMD ["python", "railway_music_story_worker.py"]
