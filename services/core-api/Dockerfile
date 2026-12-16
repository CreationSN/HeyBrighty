FROM python:3.12-slim
WORKDIR /app
RUN pip install --no-cache-dir fastapi==0.121.3 uvicorn==0.38.0 "psycopg[binary]==3.2.12"
COPY main.py .
USER 1000
CMD ["uvicorn","main:app","--host","0.0.0.0","--no-access-log"]
