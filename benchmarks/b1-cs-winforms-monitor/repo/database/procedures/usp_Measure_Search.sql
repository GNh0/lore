IF OBJECT_ID('dbo.usp_Measure_Search', 'P') IS NOT NULL DROP PROCEDURE dbo.usp_Measure_Search;
GO

CREATE PROCEDURE dbo.usp_Measure_Search
    @DEVICE_ID  VARCHAR(10) = NULL,
    @FROM_DT    DATETIME,
    @TO_DT      DATETIME,
    @SEND_YN    CHAR(1)     = NULL,
    @SORT       CHAR(2)     = 'TD'
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @SQL NVARCHAR(MAX);

    SET @SQL = N'SELECT TOP 5000 M.MEAS_ID, M.DEVICE_ID, D.DEVICE_NM, M.CH_NO, C.CH_NM, C.UNIT,
                        M.MEAS_AT, M.MEAS_VAL, M.QUALITY, M.SEND_YN, M.BATCH_NO
                   FROM dbo.TB_MEASURE M
                   JOIN dbo.TB_DEVICE D ON D.DEVICE_ID = M.DEVICE_ID
                   LEFT JOIN dbo.TB_CHANNEL C ON C.DEVICE_ID = M.DEVICE_ID AND C.CH_NO = M.CH_NO
                  WHERE M.MEAS_AT >= @FROM_DT AND M.MEAS_AT < DATEADD(DAY, 1, @TO_DT)';

    IF @DEVICE_ID IS NOT NULL SET @SQL = @SQL + N' AND M.DEVICE_ID = @DEVICE_ID';
    IF @SEND_YN IS NOT NULL SET @SQL = @SQL + N' AND M.SEND_YN = @SEND_YN';

    SET @SQL = @SQL + CASE @SORT WHEN 'TA' THEN N' ORDER BY M.MEAS_AT ASC'
                                 WHEN 'VD' THEN N' ORDER BY M.MEAS_VAL DESC'
                                 ELSE N' ORDER BY M.MEAS_AT DESC' END;

    EXEC sp_executesql @SQL,
         N'@DEVICE_ID VARCHAR(10), @FROM_DT DATETIME, @TO_DT DATETIME, @SEND_YN CHAR(1)',
         @DEVICE_ID, @FROM_DT, @TO_DT, @SEND_YN;
END
GO
