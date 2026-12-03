from email.message import EmailMessage
import logging
import smtplib

from lensdock.core.config import get_settings

logger = logging.getLogger(__name__)


def send_ops_alert(subject: str, body: str) -> bool:
    settings = get_settings()
    if not settings.ops_alert_gateway or not settings.ops_alert_to:
        logger.info("ops alert skipped")
        return False

    gateway = settings.ops_alert_gateway
    if ":" in gateway:
        host, port_str = gateway.rsplit(":", 1)
        port = int(port_str)
    else:
        host = gateway
        port = 25

    msg = EmailMessage()
    msg["Subject"] = "[LensDock] " + subject
    msg["From"] = settings.ops_alert_from
    msg["To"] = settings.ops_alert_to
    msg.set_content(body)

    try:
        with smtplib.SMTP(host, port, timeout=10) as smtp:
            smtp.send_message(msg)
        return True
    except (smtplib.SMTPException, OSError):
        logger.exception("ops alert failed")
        return False
