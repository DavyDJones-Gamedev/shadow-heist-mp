FROM ubuntu:24.04

RUN apt-get update && apt-get install -y --no-install-recommends curl unzip ca-certificates nodejs && rm -rf /var/lib/apt/lists/*

WORKDIR /game

# Godot editor binary (also runs the dedicated server and the web export)
RUN curl -fsSL -o godot.zip https://github.com/godotengine/godot/releases/download/4.7.2-stable/Godot_v4.7.2-stable_linux.x86_64.zip \
    && unzip -q godot.zip \
    && mv Godot_v4.7.2-stable_linux.x86_64 godot \
    && chmod +x godot \
    && rm godot.zip

# Official export templates (only the web template is kept)
RUN mkdir -p /root/.local/share/godot/export_templates/4.7.2.stable \
    && curl -fsSL -o /tmp/templates.tpz https://github.com/godotengine/godot/releases/download/4.7.2-stable/Godot_v4.7.2-stable_export_templates.tpz \
    && cd /tmp && unzip -q templates.tpz \
    && cp templates/web_release.zip templates/web_nothreads_release.zip templates/web_nothreads_debug.zip /root/.local/share/godot/export_templates/4.7.2.stable/ \
    && rm -rf /tmp/templates /tmp/templates.tpz

# Game project files
COPY project.godot main.tscn main.gd main.gd.uid icon.svg export_presets.cfg ./

# Build the web export into /site
RUN ./godot --headless --import || true
RUN mkdir -p /site && ./godot --headless --export-release "Web" /site/index.html

# Marketing/content website served at / (the game export stays under /game)
COPY website ./website

# Front proxy: serves the website + /site and forwards websockets to the Godot server
COPY proxy.js /proxy/proxy.js
COPY start.sh /start.sh
RUN chmod +x /start.sh

ENV GAME_PORT=9999
EXPOSE 8080

CMD ["/start.sh"]
