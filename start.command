#!/bin/zsh
set -eu
cd "${0:A:h}"
if /usr/bin/curl -fsS --max-time 2 http://127.0.0.1:3000/healthz 2>/dev/null | /usr/bin/grep -q '"telegram":'; then
  echo 'SKY SHOP уже запущен на порту 3000.'
  /usr/bin/open 'http://127.0.0.1:3000'
  exit 0
fi
for runtime in "${commands[node]:-}" /opt/homebrew/opt/node@24/bin/node /usr/local/bin/node /Applications/ChatGPT.app/Contents/Resources/node; do
  if [[ -x "$runtime" ]] && [[ "$("$runtime" -p 'process.versions.node.split(".")[0]')" == 24 ]]; then
    echo 'Остановка сервера и бота — Ctrl+C'
    "$runtime" --input-type=module -e '
      import {spawn} from "node:child_process";
      import "./server.js";
      const port=process.env.PORT || 3000;
      const local="http://127.0.0.1:"+port;
      setTimeout(async()=>{
        try {
          const response=await fetch(local+"/healthz");
          if (response.ok) spawn("/usr/bin/open",[local]);
        } catch {}
      },900);
    '
    exit 0
  fi
done
echo 'Для запуска установите Node.js 24 с nodejs.org.'
exit 1
