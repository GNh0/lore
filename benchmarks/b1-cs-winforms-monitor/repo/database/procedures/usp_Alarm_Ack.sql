IF OBJECT_ID('dbo.usp_Alarm_Ack', 'P') IS NOT NULL DROP PROCEDURE dbo.usp_Alarm_Ack;
GO

-- 경보 확인/종료 처리. @ACTION: A = 확인, C = 종료
CREATE PROCEDURE dbo.usp_Alarm_Ack
    @ALARM_NO   VARCHAR(16),
    @ACTION     CHAR(1),
    @MEMO       NVARCHAR(200) = NULL,
    @USER_ID    VARCHAR(20)
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @ST CHAR(1);
    SELECT @ST = STATUS FROM dbo.TB_ALARM WHERE ALARM_NO = @ALARM_NO;

    IF @ST IS NULL
    BEGIN
        RAISERROR(N'경보를 찾을 수 없습니다.', 16, 1);
        RETURN;
    END

    IF @ACTION = 'A'
    BEGIN
        IF @ST <> 'O'
        BEGIN
            RAISERROR(N'이미 처리된 경보입니다.', 16, 1);
            RETURN;
        END

        UPDATE dbo.TB_ALARM
           SET STATUS = 'A', ACK_USER = @USER_ID, ACK_AT = GETDATE(), ACK_MEMO = @MEMO
         WHERE ALARM_NO = @ALARM_NO;
    END
    ELSE IF @ACTION = 'C'
    BEGIN
        IF @ST NOT IN ('O', 'A')
        BEGIN
            RAISERROR(N'이미 종료된 경보입니다.', 16, 1);
            RETURN;
        END
        IF ISNULL(@MEMO, N'') = N''
        BEGIN
            RAISERROR(N'종료 사유를 입력해야 합니다.', 16, 1);
            RETURN;
        END

        UPDATE dbo.TB_ALARM
           SET STATUS = 'C',
               ACK_USER = ISNULL(ACK_USER, @USER_ID),
               ACK_AT = ISNULL(ACK_AT, GETDATE()),
               ACK_MEMO = @MEMO,
               CLEAR_AT = GETDATE()
         WHERE ALARM_NO = @ALARM_NO;
    END
    ELSE
    BEGIN
        RAISERROR(N'알 수 없는 처리 구분입니다: %s', 16, 1, @ACTION);
        RETURN;
    END
END
GO
