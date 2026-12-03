IF OBJECT_ID('dbo.usp_Device_Save', 'P') IS NOT NULL DROP PROCEDURE dbo.usp_Device_Save;
GO

-- 장비 저장. @MODE: I = 신규, U = 수정
CREATE PROCEDURE dbo.usp_Device_Save
    @MODE         CHAR(1),
    @DEVICE_ID    VARCHAR(10),
    @DEVICE_NM    NVARCHAR(50),
    @DEVICE_TYPE  CHAR(2),
    @DRIVER_CLASS VARCHAR(100),
    @UNIT_NO      INT,
    @POLL_SEC     INT,
    @USE_YN       CHAR(1),
    @USER_ID      VARCHAR(20)
AS
BEGIN
    SET NOCOUNT ON;

    IF @MODE = 'I'
    BEGIN
        IF EXISTS (SELECT 1 FROM dbo.TB_DEVICE WHERE DEVICE_ID = @DEVICE_ID)
        BEGIN
            RAISERROR(N'이미 등록된 장비 ID입니다.', 16, 1);
            RETURN;
        END

        INSERT INTO dbo.TB_DEVICE (DEVICE_ID, DEVICE_NM, DEVICE_TYPE, DRIVER_CLASS, UNIT_NO, POLL_SEC, USE_YN, STATUS, REG_DT, REG_USER)
        VALUES (@DEVICE_ID, @DEVICE_NM, @DEVICE_TYPE, @DRIVER_CLASS, @UNIT_NO, @POLL_SEC, @USE_YN, 'U', GETDATE(), @USER_ID);
    END
    ELSE IF @MODE = 'U'
    BEGIN
        UPDATE dbo.TB_DEVICE
           SET DEVICE_NM = @DEVICE_NM, DEVICE_TYPE = @DEVICE_TYPE, DRIVER_CLASS = @DRIVER_CLASS,
               UNIT_NO = @UNIT_NO, POLL_SEC = @POLL_SEC, USE_YN = @USE_YN,
               UPD_DT = GETDATE(), UPD_USER = @USER_ID
         WHERE DEVICE_ID = @DEVICE_ID;

        IF @@ROWCOUNT = 0
        BEGIN
            RAISERROR(N'수정할 장비를 찾을 수 없습니다.', 16, 1);
            RETURN;
        END
    END
END
GO
