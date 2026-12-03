@echo off
dotnet publish src\Beacon.Station -c Release -o publish\station
dotnet publish src\Beacon.ReportWorker -c Release -o publish\station
robocopy publish\station %BEACON_DEPLOY_SHARE%\station /MIR
