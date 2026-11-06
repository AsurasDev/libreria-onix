FROM docker.elastic.co/elasticsearch/elasticsearch:8.17.0

USER root
COPY entrypoint.sh /usr/local/bin/onix-elasticsearch-entrypoint.sh
RUN chmod +x /usr/local/bin/onix-elasticsearch-entrypoint.sh

ENTRYPOINT ["/bin/tini", "--", "/usr/local/bin/onix-elasticsearch-entrypoint.sh"]
CMD ["eswrapper"]
