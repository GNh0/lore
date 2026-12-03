IF OBJECT_ID('dbo.usp_Measure_Archive', 'P') IS NOT NULL DROP PROCEDURE dbo.usp_Measure_Archive;
GO

-- 측정값 보관 DB 이동
-- @DAYS : 보관 기준 일수 (기본 90일)
CREATE PROCEDURE dbo.usp_Measure_Archive
    @DAYS   INT = 30
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    DECLARE @CUT DATETIME, @CNT INT;
    SET @CNT = 0;

    IF @DAYS < 7
    BEGIN
        RAISERROR(N'보관 기준 일수는 7일 이상이어야 합니다.', 16, 1);
        RETURN;
    END

    SET @CUT = DATEADD(DAY, -@DAYS, CAST(GETDATE() AS DATE));

    BEGIN TRY
        BEGIN TRAN;

        INSERT INTO BEACON_ARC.dbo.TB_MEASURE_ARC (MEAS_ID, DEVICE_ID, CH_NO, MEAS_AT, MEAS_VAL, QUALITY, ARC_AT)
        SELECT MEAS_ID, DEVICE_ID, CH_NO, MEAS_AT, MEAS_VAL, QUALITY, GETDATE()
          FROM dbo.TB_MEASURE
         WHERE MEAS_AT < @CUT
           AND SEND_YN = 'Y';

        SET @CNT = @@ROWCOUNT;

        DELETE FROM dbo.TB_MEASURE
         WHERE MEAS_AT < @CUT
           AND SEND_YN = 'Y';

        COMMIT;
    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0 ROLLBACK;

        INSERT INTO dbo.TB_EVENT_LOG (LOG_AT, LOG_TYPE, SOURCE, MESSAGE)
        VALUES (GETDATE(), 'E', 'usp_Measure_Archive', ERROR_MESSAGE());

        THROW;
    END CATCH

    SELECT @CNT AS MOVED_CNT;
END
GO
