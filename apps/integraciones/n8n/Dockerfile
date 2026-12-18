# n8n en Railway: el volumen persistente se monta como root, pero la imagen
# oficial corre como el usuario `node`. Sin ajustar el propietario, n8n no puede
# escribir su configuración y el contenedor muere al arrancar.
#
# No se instala nada: la imagen base ha ido cambiando de Alpine a Debian, así
# que el entrypoint usa la herramienta de descenso de privilegios disponible.
FROM docker.io/n8nio/n8n:2.35.3@sha256:31375a4f730081a139bba2d379bf2efaa8e662cc9e131d12bb5e15859d4f0282

ENV NODE_FUNCTION_ALLOW_BUILTIN=crypto

USER root
COPY entrypoint.sh /usr/local/bin/railway-entrypoint.sh
COPY safe-start.mjs /usr/local/bin/n8n-safe-start.mjs
COPY workflows/01-onix-a-akeneo.json /opt/libreria-onix/01-onix-a-akeneo.json
COPY workflows/03-segundazo-inventory.json /opt/libreria-onix/03-segundazo-inventory.json
COPY workflows/04-thema-clasificacion.json /opt/libreria-onix/04-thema-clasificacion.json
COPY workflows/05-celesa-intake.json /opt/libreria-onix/05-celesa-intake.json
COPY workflows/06-akeneo-medusa-events.json /opt/libreria-onix/06-akeneo-medusa-events.json
COPY workflows/07-erpnext-book-inventory.json /opt/libreria-onix/07-erpnext-book-inventory.json
RUN chmod +x /usr/local/bin/railway-entrypoint.sh

ENTRYPOINT ["/usr/local/bin/railway-entrypoint.sh"]
