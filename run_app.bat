@echo off
cd /d "%~dp0"
echo ========================================================================
echo   Simulateur KCl - Demarrage du serveur web local...
echo   Lien a ouvrir dans le navigateur : http://127.0.0.1:8055
echo ========================================================================
where python >nul 2>nul
if %errorlevel%==0 (
    python app.py
) else (
    py app.py
)
pause

