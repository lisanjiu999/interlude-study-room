@echo off
chcp 65001 >nul
cd /d "%~dp0"
set "TTS_PYTHON=D:\AIvideo\.tmp\interlude-voice\venv\Scripts\python.exe"
if not exist "%TTS_PYTHON%" (
  echo 未找到本地 Qwen3-TTS 环境：%TTS_PYTHON%
  pause
  exit /b 1
)
echo 正在启动小深本地 Qwen3-TTS 原声服务（http://127.0.0.1:4179）...
"%TTS_PYTHON%" scripts\tts_server.py
pause
