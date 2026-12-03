IF OBJECT_ID('dbo.usp_Alarm_Delete', 'P') IS NOT NULL DROP PROCEDURE dbo.usp_Alarm_Delete;
GO

-- 경보 삭제 (물리 삭제)
CREATE PROCEDURE dbo.usp_Alarm_Delete
    @ALARM_NO   VARCHAR(16)
AS
BEGIN
    SET NOCOUNT ON;

    UPDATE dbo.TB_ALARM
       SET STATUS = 'X'
     WHERE ALARM_NO = @ALARM_NO
       AND STATUS = 'C';

    IF @@ROWCOUNT = 0
    BEGIN
        RAISERROR(N'삭제할 수 없는 상태입니다.', 16, 1);
        RETURN;
    END
END
GO
