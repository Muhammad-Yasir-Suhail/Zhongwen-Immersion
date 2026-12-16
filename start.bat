@echo off
cd /d "%~dp0"
rem Open the browser only once the server answers, so the page never loads half-way
start "" /b powershell -NoProfile -WindowStyle Hidden -Command "for($i=0;$i -lt 100;$i++){try{(New-Object Net.Sockets.TcpClient).Connect('127.0.0.1',8652);break}catch{Start-Sleep -Milliseconds 200}}; Start-Process http://localhost:8652"
rem --watch restarts the server by itself whenever its code (tools\serve.mjs) is updated
node --watch-path=tools --watch-preserve-output tools\serve.mjs 8652
