"""Ponto de entrada da BugArena online.

Local:      python run.py            (http://localhost:5000)
Produção:   gunicorn --worker-class geventwebsocket.gunicorn.workers.GeventWebSocketWorker \
                --workers 1 --bind 0.0.0.0:$PORT run:app
"""
import os

from app import create_app

app = create_app()
socketio = app.extensions["socketio"]

if __name__ == "__main__":
    socketio.run(app, host="0.0.0.0", port=int(os.environ.get("PORT", "5000")),
                 debug=os.environ.get("FLASK_DEBUG") == "1",
                 allow_unsafe_werkzeug=True)
