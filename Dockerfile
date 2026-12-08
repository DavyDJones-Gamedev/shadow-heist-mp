FROM ubuntu:24.04

RUN apt-get update && apt-get install -y --no-install-recommends curl unzip ca-certificates && rm -rf /var/lib/apt/lists/*

WORKDIR /game

RUN curl -fsSL -o godot.zip https://github.com/godotengine/godot/releases/download/4.7.2-stable/Godot_v4.7.2-stable_linux.x86_64.zip \
    && unzip -q godot.zip \
    && mv Godot_v4.7.2-stable_linux.x86_64 godot \
    && chmod +x godot \
    && rm godot.zip

COPY project.godot main.tscn main.gd main.gd.uid icon.svg ./

RUN ./godot --headless --import >/dev/null 2>&1 || true

ENV PORT=8080
EXPOSE 8080

CMD ["./godot", "--headless", "--path", ".", "--", "--server"]
