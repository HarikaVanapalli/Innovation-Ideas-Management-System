import datetime
from fastapi import FastAPI, HTTPException, Depends, Query
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session
from pydantic import BaseModel, Field
from typing import Optional, List, Dict, Any

from .database import init_db, get_db, UserModel, IdeaModel, StatusHistoryModel, CommentModel
from .similarity import TextSimilarityEngine
from .chatbot import ChatBotAssistant
from .notifications import StaleNotificationService, start_scheduler

# Create FastAPI instance with elegant metadata
app = FastAPI(
    title="Innovation Ideas Management API",
    description="Backend API for secure submission, duplicate checks, reviewer tracking, and chatbot queries.",
    version="1.0.0"
)

# Enable CORS for frontend integration
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # Permits all origins for easy corporate network configuration
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Startup hook to prepare database tables and start the stale idea cron job
@app.on_event("startup")
def on_startup():
    init_db()
    start_scheduler()
    print("FastAPI startup: Database verified & background scheduler running.")

# --- PYDANTIC DTO SCHEMAS ---

class UserLogin(BaseModel):
    employee_id: str = Field(..., example="EMP101")
    email: str = Field(..., example="john.doe@company.com")
    name: str = Field(..., example="John Doe")
    role: Optional[str] = Field("regular", example="regular") # regular, reviewer, admin

class IdeaCheckDuplicate(BaseModel):
    title: str
    abstract: str
    description: str

class IdeaSubmission(BaseModel):
    employee_id: str
    email: str
    title: str
    abstract: str
    description: str
    category: Optional[str] = "Process Improvement"
    force_submit: Optional[bool] = False # True if user wants to bypass similarity warning

class StatusUpdate(BaseModel):
    new_status: str
    changed_by: str
    feedback: Optional[str] = None

class CommentCreate(BaseModel):
    author_id: str
    content: str

class CollaborationRequest(BaseModel):
    requester_id: str
    requester_email: str
    message: Optional[str] = "I would like to request to be added to the team and collaborate on this project."

class ChatQuery(BaseModel):
    query: str

# --- REST ENDPOINTS ---

@app.post("/api/auth/login")
def login(payload: UserLogin, db: Session = Depends(get_db)):
    """
    Validates user credentials (Mock SSO).
    Creates a new user record if they login for the first time.
    """
    user = db.query(UserModel).filter(UserModel.employee_id == payload.employee_id).first()
    if not user:
        # Create a new employee entry
        user = UserModel(
            employee_id=payload.employee_id,
            email=payload.email,
            name=payload.name,
            role=payload.role
        )
        db.add(user)
        db.commit()
        db.refresh(user)
    else:
        # Update user name/email if modified in login SSO payload
        user.name = payload.name
        user.email = payload.email
        if payload.role and payload.role != "regular" and user.role == "regular":
            user.role = payload.role
        db.commit()
        db.refresh(user)

    return {
        "employee_id": user.employee_id,
        "email": user.email,
        "name": user.name,
        "role": user.role
    }

@app.post("/api/ideas/check-duplicate")
def check_duplicate(payload: IdeaCheckDuplicate, db: Session = Depends(get_db)):
    """
    Dry-run to verify similarity scores against existing ideas prior to submission.
    """
    existing_ideas = db.query(IdeaModel).all()
    new_text = f"{payload.title} {payload.title} {payload.abstract} {payload.description}"
    
    ideas_list = []
    for idea in existing_ideas:
        ideas_list.append({
            "id": idea.id,
            "title": idea.title,
            "abstract": idea.abstract,
            "description": idea.description,
            "owner_id": idea.owner_id,
            "status": idea.status
        })

    matches = TextSimilarityEngine.check_duplicates_in_corpus(
        new_idea_text=new_text,
        existing_ideas=ideas_list,
        threshold=0.75
    )

    return {
        "duplicate_detected": len(matches) > 0,
        "similar_ideas": matches
    }

@app.post("/api/ideas")
def submit_idea(payload: IdeaSubmission, db: Session = Depends(get_db)):
    """
    Submits a new idea. Checks similarity against all existing items.
    If similarity >= 0.75 and force_submit is False, returns duplicate matches as a warning.
    If similarity < 0.75 or force_submit is True, saves the new idea in status 'New / Submitted'.
    """
    # 1. Sync User Account
    user = db.query(UserModel).filter(UserModel.employee_id == payload.employee_id).first()
    if not user:
        user = UserModel(
            employee_id=payload.employee_id,
            email=payload.email,
            name=payload.employee_id.split("@")[0].capitalize(),
            role="regular"
        )
        db.add(user)
        db.commit()
        db.refresh(user)

    # 2. Similarity Check (unless bypassed by force_submit)
    new_text = f"{payload.title} {payload.title} {payload.abstract} {payload.description}"
    
    if not payload.force_submit:
        existing_ideas = db.query(IdeaModel).all()
        ideas_list = []
        for idea in existing_ideas:
            ideas_list.append({
                "id": idea.id,
                "title": idea.title,
                "abstract": idea.abstract,
                "description": idea.description,
                "owner_id": idea.owner_id,
                "status": idea.status
            })

        matches = TextSimilarityEngine.check_duplicates_in_corpus(
            new_idea_text=new_text,
            existing_ideas=ideas_list,
            threshold=0.75
        )

        if len(matches) > 0:
            return {
                "duplicate_detected": True,
                "similar_ideas": matches,
                "message": "We found a highly similar idea already stored in the system. Check below to collaborate!"
            }

    # 3. Save as New Idea
    new_idea = IdeaModel(
        title=payload.title,
        abstract=payload.abstract,
        description=payload.description,
        status="New / Submitted",
        category=payload.category,
        owner_id=payload.employee_id,
        created_at=datetime.datetime.utcnow(),
        updated_at=datetime.datetime.utcnow()
    )
    db.add(new_idea)
    db.commit()
    db.refresh(new_idea)

    # Log initial status history row
    history_log = StatusHistoryModel(
        idea_id=new_idea.id,
        old_status="-",
        new_status="New / Submitted",
        changed_by=payload.employee_id,
        feedback="Idea originally submitted.",
        created_at=datetime.datetime.utcnow()
    )
    db.add(history_log)
    db.commit()

    return {
        "duplicate_detected": False,
        "idea_id": new_idea.id,
        "title": new_idea.title,
        "status": new_idea.status
    }

@app.get("/api/ideas")
def list_ideas(
    status: Optional[str] = None,
    owner_id: Optional[str] = None,
    category: Optional[str] = None,
    search: Optional[str] = None,
    db: Session = Depends(get_db)
):
    """
    Returns lists of ideas dynamically applying multi-filters (status, owner, category, search keyword).
    """
    query = db.query(IdeaModel)

    if status:
        query = query.filter(IdeaModel.status == status)
    if owner_id:
        query = query.filter(IdeaModel.owner_id == owner_id)
    if category:
        query = query.filter(IdeaModel.category == category)
    if search:
        # Case insensitive substring search across title, abstract, description
        search_filter = f"%{search.lower()}%"
        query = query.filter(
            (IdeaModel.title.ilike(search_filter)) | 
            (IdeaModel.abstract.ilike(search_filter)) |
            (IdeaModel.description.ilike(search_filter))
        )

    # Return descending (latest first)
    return query.order_by(IdeaModel.updated_at.desc()).all()

@app.get("/api/ideas/stats")
def get_stats(db: Session = Depends(get_db)):
    """
    High-level counter aggregations for dashboard widgets.
    """
    ideas = db.query(IdeaModel).all()
    
    total = len(ideas)
    statuses = {
        "New / Submitted": 0,
        "Under Review": 0,
        "Approved": 0,
        "Rejected": 0,
        "In Progress": 0,
        "Completed": 0,
        "On Hold": 0
    }
    
    for idea in ideas:
        if idea.status in statuses:
            statuses[idea.status] += 1
            
    return {
        "total": total,
        "new": statuses["New / Submitted"],
        "review": statuses["Under Review"],
        "approved": statuses["Approved"],
        "rejected": statuses["Rejected"],
        "progress": statuses["In Progress"],
        "completed": statuses["Completed"],
        "on_hold": statuses["On Hold"]
    }

@app.get("/api/ideas/{idea_id}")
def get_idea_detail(idea_id: int, db: Session = Depends(get_db)):
    """
    Fetches full idea specifications including comments and status history audit logs.
    """
    idea = db.query(IdeaModel).filter(IdeaModel.id == idea_id).first()
    if not idea:
        raise HTTPException(status_code=404, detail="Idea not found")
        
    comments = db.query(CommentModel).filter(CommentModel.idea_id == idea_id).order_by(CommentModel.created_at.desc()).all()
    history = db.query(StatusHistoryModel).filter(StatusHistoryModel.idea_id == idea_id).order_by(StatusHistoryModel.created_at.desc()).all()
    
    return {
        "id": idea.id,
        "title": idea.title,
        "abstract": idea.abstract,
        "description": idea.description,
        "status": idea.status,
        "category": idea.category,
        "owner_id": idea.owner_id,
        "reviewer_id": idea.reviewer_id,
        "created_at": idea.created_at,
        "updated_at": idea.updated_at,
        "comments": comments,
        "history": history
    }

@app.put("/api/ideas/{idea_id}/status")
def update_idea_status(idea_id: int, payload: StatusUpdate, db: Session = Depends(get_db)):
    """
    Updates the status of an idea. Logs status changes in history log.
    Can also assign a reviewer if they perform the status update.
    """
    idea = db.query(IdeaModel).filter(IdeaModel.id == idea_id).first()
    if not idea:
        raise HTTPException(status_code=404, detail="Idea not found")

    old_status = idea.status
    idea.status = payload.new_status
    idea.updated_at = datetime.datetime.utcnow()
    
    # If a reviewer updates it, register them as the reviewer
    changer = db.query(UserModel).filter(UserModel.employee_id == payload.changed_by).first()
    if changer and changer.role in ["reviewer", "admin"]:
        idea.reviewer_id = payload.changed_by

    db.commit()

    # Log status history entry
    history_log = StatusHistoryModel(
        idea_id=idea.id,
        old_status=old_status,
        new_status=payload.new_status,
        changed_by=payload.changed_by,
        feedback=payload.feedback or f"Status shifted from {old_status} to {payload.new_status}.",
        created_at=datetime.datetime.utcnow()
    )
    db.add(history_log)
    db.commit()

    return {
        "idea_id": idea.id,
        "new_status": idea.status,
        "reviewer_id": idea.reviewer_id,
        "updated_at": idea.updated_at
    }

@app.post("/api/ideas/{idea_id}/comments")
def add_comment(idea_id: int, payload: CommentCreate, db: Session = Depends(get_db)):
    """
    Posts a review/collaboration note to an idea page.
    """
    idea = db.query(IdeaModel).filter(IdeaModel.id == idea_id).first()
    if not idea:
        raise HTTPException(status_code=404, detail="Idea not found")
        
    comment = CommentModel(
        idea_id=idea_id,
        author_id=payload.author_id,
        content=payload.content,
        created_at=datetime.datetime.utcnow()
    )
    db.add(comment)
    # Trigger updated_at on the idea as well to show activity
    idea.updated_at = datetime.datetime.utcnow()
    db.commit()
    db.refresh(comment)
    
    return comment

@app.post("/api/ideas/{idea_id}/collaborate")
def request_collaboration(idea_id: int, payload: CollaborationRequest, db: Session = Depends(get_db)):
    """
    Allows a user to send a collaboration proposal. 
    This creates an in-app comment on the idea page detailing the request.
    """
    idea = db.query(IdeaModel).filter(IdeaModel.id == idea_id).first()
    if not idea:
        raise HTTPException(status_code=404, detail="Idea not found")

    content = f"🤝 **COLLABORATION REQUEST** from {payload.requester_email} (Employee ID: {payload.requester_id}):\n\n\"{payload.message}\""
    
    comment = CommentModel(
        idea_id=idea_id,
        author_id=payload.requester_id,
        content=content,
        created_at=datetime.datetime.utcnow()
    )
    db.add(comment)
    idea.updated_at = datetime.datetime.utcnow()
    db.commit()
    db.refresh(comment)
    
    return {
        "status": "success",
        "message": f"Collaboration request dispatched! A notification note is posted on the idea board.",
        "comment": comment
    }

# --- ASSISTANT & CHATBOT ---

@app.post("/api/assistant/chat")
def chatbot_chat(payload: ChatQuery, db: Session = Depends(get_db)):
    """
    Exposes the Natural Language Chat widget interface.
    """
    result = ChatBotAssistant.process_query(db, payload.query)
    return result

# --- NOTIFICATION AND STALENESS TRIGGERS ---

@app.get("/api/notifications")
def get_notifications():
    """
    Fetches the tray logs of recently triggered mock notifications.
    """
    return StaleNotificationService.get_in_app_notifications()

@app.post("/api/notifications/trigger-scan")
def trigger_staleness_scan(db: Session = Depends(get_db)):
    """
    Manual override endpoint to immediately run the 5-day staleness inspection.
    Returns list of compiled alert notifications.
    """
    alerts = StaleNotificationService.check_stalled_ideas(db)
    return {
        "scan_status": "completed",
        "timestamp": datetime.datetime.utcnow().isoformat(),
        "alerts_triggered_count": len(alerts),
        "alerts": alerts
    }
