import os
import datetime
import logging
from typing import List, Dict, Any
from sqlalchemy.orm import Session
from .database import SessionLocal, IdeaModel, UserModel

# Setup logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("notifications")

# JSON storage file for mock in-app notifications to persist alerts
NOTIFICATIONS_FILE = "notifications_log.txt"

class StaleNotificationService:
    @classmethod
    def check_stalled_ideas(cls, db: Session) -> List[Dict[str, Any]]:
        """
        Scans all ideas with status 'In Progress' and detects if they haven't been updated for > 5 days.
        Returns a list of compiled notification records.
        """
        logger.info("Executing stalled ideas check...")
        
        # Calculate the cutoff threshold (5 days ago)
        # Note: For testing convenience, in real life we check days=5. 
        # If we want a shorter period we can configure it, but we'll stick to 5 days.
        cutoff_date = datetime.datetime.utcnow() - datetime.timedelta(days=5)
        
        # Query database for ideas matching criteria
        stalled_ideas = db.query(IdeaModel).filter(
            IdeaModel.status == "In Progress",
            IdeaModel.updated_at <= cutoff_date
        ).all()
        
        notifications_sent = []
        
        for idea in stalled_ideas:
            owner = db.query(UserModel).filter(UserModel.employee_id == idea.owner_id).first()
            owner_email = owner.email if owner else idea.owner_id
            
            # Formulate the alert details
            subject = f"ACTION REQUIRED: Innovation Idea Stalled - '{idea.title}'"
            body = (
                f"Dear Owner ({owner_email}),\n\n"
                f"Your innovation idea titled '{idea.title}' (ID: {idea.id}) has been in 'In Progress' status "
                f"with no updates for more than 5 days. Its last activity was logged on {idea.updated_at.strftime('%Y-%m-%d %H:%M:%S')}.\n\n"
                f"Please take action: post a progress update or transition the status (e.g. Completed, On Hold) "
                f"in the innovation dashboard so other teams stay aligned.\n\n"
                f"Best regards,\n"
                f"Innovation Board Admin Service"
            )
            
            # 1. Print/log the email (console alert)
            logger.info("==================================================")
            logger.info(f"MOCK EMAIL SENT:")
            logger.info(f"Recipient: {owner_email}")
            logger.info(f"Subject: {subject}")
            logger.info(f"Content:\n{body}")
            logger.info("==================================================")
            
            alert = {
                "idea_id": idea.id,
                "idea_title": idea.title,
                "owner_id": idea.owner_id,
                "owner_email": owner_email,
                "last_update": idea.updated_at.isoformat(),
                "days_stalled": (datetime.datetime.utcnow() - idea.updated_at).days,
                "timestamp": datetime.datetime.utcnow().isoformat(),
                "subject": subject,
                "message": body
            }
            notifications_sent.append(alert)
            
            # Save the alert to a persistent in-app notifications log file so frontend can pull and display it
            cls.save_in_app_notification(alert)
            
        return notifications_sent

    @classmethod
    def save_in_app_notification(cls, alert: Dict[str, Any]):
        """Append the mock alert to a local file for in-app display."""
        try:
            line = f"{alert['timestamp']}|{alert['idea_id']}|{alert['idea_title']}|{alert['owner_email']}|{alert['message'].replace(chr(10), '[NEWLINE]')}\n"
            with open(NOTIFICATIONS_FILE, "a", encoding="utf-8") as f:
                f.write(line)
        except Exception as e:
            logger.error(f"Error saving in-app notification: {e}")

def log_in_app_alert(idea_id: int, idea_title: str, owner_email: str, message: str):
    alert = {
        "timestamp": datetime.datetime.utcnow().isoformat(),
        "idea_id": idea_id,
        "idea_title": idea_title,
        "owner_email": owner_email,
        "message": message
    }
    StaleNotificationService.save_in_app_notification(alert)

    @classmethod
    def get_in_app_notifications(cls) -> List[Dict[str, Any]]:
        """Reads and formats the notifications log for REST API rendering."""
        if not os.path.exists(NOTIFICATIONS_FILE):
            return []
        
        notifications = []
        try:
            with open(NOTIFICATIONS_FILE, "r", encoding="utf-8") as f:
                lines = f.readlines()
                
            for line in lines:
                parts = line.strip().split("|")
                if len(parts) >= 5:
                    notifications.append({
                        "timestamp": parts[0],
                        "idea_id": int(parts[1]),
                        "idea_title": parts[2],
                        "owner_email": parts[3],
                        "message": parts[4].replace("[NEWLINE]", "\n")
                    })
        except Exception as e:
            logger.error(f"Error reading in-app notifications: {e}")
            
        # Return descending (latest first)
        return notifications[::-1]

# Background Cron Scheduler Engine
def start_scheduler():
    try:
        from apscheduler.schedulers.background import BackgroundScheduler
        scheduler = BackgroundScheduler()
        
        # Scheduled check every 12 hours
        def scheduled_job():
            db = SessionLocal()
            try:
                StaleNotificationService.check_stalled_ideas(db)
            finally:
                db.close()
                
        scheduler.add_job(scheduled_job, "interval", hours=12)
        scheduler.start()
        logger.info("Background Notification Scheduler initialized successfully (runs every 12 hours).")
    except Exception as e:
        logger.error(f"Failed to start APScheduler: {e}")
