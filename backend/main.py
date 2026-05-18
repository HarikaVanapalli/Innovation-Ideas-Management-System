import os
import datetime
from fastapi import FastAPI, HTTPException, Depends, Query
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session
from pydantic import BaseModel, Field
from typing import Optional, List, Dict, Any

from .database import init_db, get_db, UserModel, IdeaModel, StatusHistoryModel, CommentModel, AbstractModel
from .similarity import TextSimilarityEngine
from .chatbot import ChatBotAssistant
from .notifications import StaleNotificationService, start_scheduler, log_in_app_alert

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
    email: Optional[str] = Field(None, example="john.doe@company.com")
    name: Optional[str] = Field(None, example="John Doe")
    role: Optional[str] = Field("regular", example="regular") # regular, reviewer, admin
    domain: Optional[str] = Field("DevOps", example="DevOps")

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
    contribution_type: Optional[str] = "Individual"
    team_name: Optional[str] = None
    domain_tag: Optional[str] = "DevOps"
    force_submit: Optional[bool] = False # True if user wants to bypass similarity warning
    justification: Optional[str] = None

class StatusUpdate(BaseModel):
    new_status: str
    changed_by: str
    feedback: Optional[str] = None
    new_domain_tag: Optional[str] = None

class CommentCreate(BaseModel):
    author_id: str
    content: str

class CollaborationRequest(BaseModel):
    requester_id: str
    requester_email: str
    message: Optional[str] = "I would like to request to be added to the team and collaborate on this project."

class AbstractReview(BaseModel):
    status: str  # "Approved" or "Rejected"
    changed_by: str
    feedback: Optional[str] = None

class ChatQuery(BaseModel):
    query: str

class UserUpdateRole(BaseModel):
    role: str
    domain: Optional[str] = "DevOps"

# --- REST ENDPOINTS ---

@app.get("/")
def root():
    return {"message": "Welcome to Innovation Ideas Management API", "status": "Running"}

@app.post("/api/auth/login")
def login(payload: UserLogin, db: Session = Depends(get_db)):
    """
    Validates user credentials (Mock SSO).
    Creates a new user record if they login for the first time.
    """
    user = db.query(UserModel).filter(UserModel.employee_id == payload.employee_id).first()
    if not user:
        if not payload.email or not payload.name:
            raise HTTPException(status_code=400, detail="Registration requires email and name")
        # Create a new employee entry
        user = UserModel(
            employee_id=payload.employee_id,
            email=payload.email,
            name=payload.name,
            role=payload.role or "regular",
            domain=payload.domain or "DevOps",
            is_first_login=True
        )
        db.add(user)
        db.commit()
        db.refresh(user)
    else:
        # Update user name/email/domain if modified in login SSO payload (only if provided)
        if payload.name:
            user.name = payload.name
        if payload.email:
            user.email = payload.email
        if payload.domain:
            user.domain = payload.domain
        if payload.role and payload.role != "regular" and user.role == "regular":
            user.role = payload.role
        db.commit()
        db.refresh(user)

    return {
        "employee_id": user.employee_id,
        "email": user.email,
        "name": user.name,
        "role": user.role,
        "domain": user.domain,
        "is_first_login": user.is_first_login
    }

@app.post("/api/auth/dismiss-onboarding")
def dismiss_onboarding(payload: Dict[str, str], db: Session = Depends(get_db)):
    """
    Dismisses the onboarding tour and flags is_first_login = False in the database.
    """
    employee_id = payload.get("employee_id")
    user = db.query(UserModel).filter(UserModel.employee_id == employee_id).first()
    if user:
        user.is_first_login = False
        db.commit()
        return {"status": "success", "is_first_login": False}
    raise HTTPException(status_code=404, detail="User not found")

def log_in_app_alert(idea_id: int, idea_title: str, owner_email: str, message: str):
    alert = {
        "timestamp": datetime.datetime.utcnow().isoformat(),
        "idea_id": idea_id,
        "idea_title": idea_title,
        "owner_email": owner_email,
        "message": message
    }
    StaleNotificationService.save_in_app_notification(alert)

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
            role="regular",
            domain=payload.domain_tag or "DevOps"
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

    # 3. Domain-Based Auto-Routing Reviewer Lookup
    domain_tag_val = payload.domain_tag or "DevOps"
    assigned_reviewer = db.query(UserModel).filter(
        UserModel.role == "reviewer",
        UserModel.domain == domain_tag_val
    ).first()
    
    reviewer_id_val = assigned_reviewer.employee_id if assigned_reviewer else None

    # 4. Save as New Idea
    new_idea = IdeaModel(
        title=payload.title,
        abstract=payload.abstract,
        description=payload.description,
        status="New / Submitted",
        category=payload.category,
        contribution_type=payload.contribution_type or "Individual",
        team_name=payload.team_name,
        domain_tag=domain_tag_val,
        owner_id=payload.employee_id,
        reviewer_id=reviewer_id_val,
        created_at=datetime.datetime.utcnow(),
        updated_at=datetime.datetime.utcnow()
    )
    db.add(new_idea)
    db.commit()
    db.refresh(new_idea)

    # Log initial status history row with justification if bypassed
    feedback_text = "Idea originally submitted."
    if payload.force_submit and payload.justification:
        feedback_text = f"Idea force-submitted. Justification: {payload.justification}"

    history_log = StatusHistoryModel(
        idea_id=new_idea.id,
        old_status="-",
        new_status="New / Submitted",
        changed_by=payload.employee_id,
        feedback=feedback_text,
        created_at=datetime.datetime.utcnow()
    )
    db.add(history_log)
    db.commit()

    if reviewer_id_val and assigned_reviewer:
        log_in_app_alert(
            idea_id=new_idea.id,
            idea_title=new_idea.title,
            owner_email=assigned_reviewer.email,
            message=f"A new idea '{new_idea.title}' in the {domain_tag_val} domain has been submitted and assigned to you for review."
        )

    return {
        "duplicate_detected": False,
        "idea_id": new_idea.id,
        "title": new_idea.title,
        "status": new_idea.status,
        "reviewer_id": new_idea.reviewer_id
    }

@app.get("/api/ideas")
def list_ideas(
    status: Optional[str] = None,
    owner_id: Optional[str] = None,
    reviewer_id: Optional[str] = None,
    category: Optional[str] = None,
    search: Optional[str] = None,
    role: Optional[str] = None,
    db: Session = Depends(get_db)
):
    """
    Returns lists of ideas dynamically applying multi-filters (status, owner, category, search keyword).
    Enforces Double-Blind filters for Reviewer role.
    """
    query = db.query(IdeaModel)

    if role == "reviewer" and reviewer_id:
        # Filter ideas matching the reviewer's domain tag rather than hard locking reviewer_id
        reviewer = db.query(UserModel).filter(UserModel.employee_id == reviewer_id).first()
        if reviewer:
            query = query.filter(IdeaModel.domain_tag == reviewer.domain)
    else:
        if reviewer_id:
            query = query.filter(IdeaModel.reviewer_id == reviewer_id)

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

    results = query.order_by(IdeaModel.updated_at.desc()).all()
    
    if role == "reviewer":
        # De-bias elements to eliminate reviewer bias (strip owner_id, team_name)
        de_biased_results = []
        for idea in results:
            de_biased_results.append({
                "id": idea.id,
                "title": idea.title,
                "abstract": idea.abstract,
                "description": idea.description,
                "status": idea.status,
                "category": idea.category,
                "contribution_type": idea.contribution_type,
                "domain_tag": idea.domain_tag,
                "created_at": idea.created_at,
                "updated_at": idea.updated_at
            })
        return de_biased_results
    
    return results

@app.get("/api/ideas/stats")
def get_stats(
    reviewer_id: Optional[str] = None,
    role: Optional[str] = None,
    db: Session = Depends(get_db)
):
    """
    High-level counter aggregations for dashboard widgets.
    """
    query = db.query(IdeaModel)
    
    if role == "reviewer" and reviewer_id:
        reviewer = db.query(UserModel).filter(UserModel.employee_id == reviewer_id).first()
        if reviewer:
            query = query.filter(IdeaModel.domain_tag == reviewer.domain)
            
    ideas = query.all()
    
    total = len(ideas)
    statuses = {
        "New / Submitted": 0,
        "Under Review": 0,
        "Approved": 0,
        "Rejected": 0,
        "In Progress": 0,
        "Completed": 0,
        "On Hold": 0,
        "Duplicate": 0,
        "Incorrect Categorization": 0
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
        "on_hold": statuses["On Hold"],
        "duplicate": statuses["Duplicate"],
        "incorrect_categorization": statuses["Incorrect Categorization"]
    }

@app.get("/api/ideas/{idea_id}")
def get_idea_detail(idea_id: int, role: Optional[str] = None, db: Session = Depends(get_db)):
    """
    Fetches full idea specifications including comments and status history audit logs.
    Enforces Double-Blind filters for Reviewers.
    """
    idea = db.query(IdeaModel).filter(IdeaModel.id == idea_id).first()
    if not idea:
        raise HTTPException(status_code=404, detail="Idea not found")
        
    comments = db.query(CommentModel).filter(CommentModel.idea_id == idea_id).order_by(CommentModel.created_at.desc()).all()
    history = db.query(StatusHistoryModel).filter(StatusHistoryModel.idea_id == idea_id).order_by(StatusHistoryModel.created_at.desc()).all()
    
    abstract_info = None
    if idea.abstract_relation:
        abstract_info = {
            "id": idea.abstract_relation.id,
            "file_name": idea.abstract_relation.file_name,
            "status": idea.abstract_relation.status,
            "feedback": idea.abstract_relation.feedback,
            "submitted_at": idea.abstract_relation.submitted_at
        }

    if role == "reviewer":
        # Map comments to de-biased list (replace names/emails with author role display)
        de_biased_comments = []
        for comment in comments:
            author = db.query(UserModel).filter(UserModel.employee_id == comment.author_id).first()
            role_display = "Reviewer"
            if author:
                if author.role == "reviewer":
                    role_display = "Reviewer"
                elif author.employee_id == idea.owner_id:
                    role_display = "Owner"
                else:
                    role_display = "Collaborator"
            de_biased_comments.append({
                "id": comment.id,
                "idea_id": comment.idea_id,
                "content": comment.content,
                "created_at": comment.created_at,
                "author_role_display": role_display
            })
            
        de_biased_history = []
        for h in history:
            de_biased_history.append({
                "id": h.id,
                "idea_id": h.idea_id,
                "old_status": h.old_status,
                "new_status": h.new_status,
                "feedback": h.feedback,
                "created_at": h.created_at
            })

        return {
            "id": idea.id,
            "title": idea.title,
            "abstract": idea.abstract,
            "description": idea.description,
            "status": idea.status,
            "category": idea.category,
            "contribution_type": idea.contribution_type,
            "domain_tag": idea.domain_tag,
            "created_at": idea.created_at,
            "updated_at": idea.updated_at,
            "comments": de_biased_comments,
            "history": de_biased_history,
            "abstract_relation": abstract_info
        }

    # Standard Admin/Owner View - fully featured
    full_comments = []
    for comment in comments:
        author = db.query(UserModel).filter(UserModel.employee_id == comment.author_id).first()
        author_name = author.name if author else comment.author_id
        author_email = author.email if author else "unknown@corp.com"
        full_comments.append({
            "id": comment.id,
            "idea_id": comment.idea_id,
            "content": comment.content,
            "created_at": comment.created_at,
            "author_name": author_name,
            "author_email": author_email,
            "author_role": author.role if author else "regular"
        })

    full_history = []
    for h in history:
        changer = db.query(UserModel).filter(UserModel.employee_id == h.changed_by).first()
        changer_name = changer.name if changer else h.changed_by
        full_history.append({
            "id": h.id,
            "idea_id": h.idea_id,
            "old_status": h.old_status,
            "new_status": h.new_status,
            "feedback": h.feedback,
            "changed_by_name": changer_name,
            "created_at": h.created_at
        })

    return {
        "id": idea.id,
        "title": idea.title,
        "abstract": idea.abstract,
        "description": idea.description,
        "status": idea.status,
        "category": idea.category,
        "contribution_type": idea.contribution_type,
        "team_name": idea.team_name,
        "domain_tag": idea.domain_tag,
        "owner_id": idea.owner_id,
        "owner_name": idea.owner.name if idea.owner else "Unknown",
        "owner_email": idea.owner.email if idea.owner else "Unknown",
        "reviewer_id": idea.reviewer_id,
        "reviewer_name": idea.reviewer.name if idea.reviewer else "Unassigned",
        "created_at": idea.created_at,
        "updated_at": idea.updated_at,
        "comments": full_comments,
        "history": full_history,
        "abstract_relation": abstract_info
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
    old_domain = idea.domain_tag
    idea.status = payload.new_status
    idea.updated_at = datetime.datetime.utcnow()
    
    # Check if this is an "Incorrect Categorization" re-routing
    if payload.new_status == "Incorrect Categorization" and payload.new_domain_tag:
        idea.domain_tag = payload.new_domain_tag
        # Auto-route matching reviewer of the new domain competency
        new_reviewer = db.query(UserModel).filter(
            UserModel.role == "reviewer",
            UserModel.domain == payload.new_domain_tag
        ).first()
        idea.reviewer_id = new_reviewer.employee_id if new_reviewer else None
    else:
        # If a reviewer updates it, register them as the reviewer
        changer = db.query(UserModel).filter(UserModel.employee_id == payload.changed_by).first()
        if changer and changer.role in ["reviewer", "admin"]:
            idea.reviewer_id = payload.changed_by

    db.commit()

    # Log status history entry
    hist_feedback = payload.feedback
    if not hist_feedback:
        if payload.new_status == "Incorrect Categorization" and payload.new_domain_tag:
            hist_feedback = f"Incorrect categorization detected. Domain focus re-routed from {old_domain} to {payload.new_domain_tag}."
        else:
            hist_feedback = f"Status shifted from {old_status} to {payload.new_status}."

    history_log = StatusHistoryModel(
        idea_id=idea.id,
        old_status=old_status,
        new_status=payload.new_status,
        changed_by=payload.changed_by,
        feedback=hist_feedback,
        created_at=datetime.datetime.utcnow()
    )
    db.add(history_log)
    db.commit()

    # Trigger automatic notification updates for the owner
    owner = db.query(UserModel).filter(UserModel.employee_id == idea.owner_id).first()
    if owner:
        if payload.new_status == "Approved":
            log_in_app_alert(
                idea_id=idea.id,
                idea_title=idea.title,
                owner_email=owner.email,
                message="Your idea has been approved. Please submit the abstract within 1 week."
            )
        elif payload.new_status == "Rejected":
            log_in_app_alert(
                idea_id=idea.id,
                idea_title=idea.title,
                owner_email=owner.email,
                message=f"Your idea was rejected. Reason: {payload.feedback or 'No justification provided.'}"
            )
        elif payload.new_status == "Incorrect Categorization":
            log_in_app_alert(
                idea_id=idea.id,
                idea_title=idea.title,
                owner_email=owner.email,
                message=f"Your idea was marked as Incorrect Categorization and re-routed to the {payload.new_domain_tag} domain. Reason: {payload.feedback or 'No explanation provided.'}"
            )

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

# --- ABSTRACT FILES UPLOAD & EVALUATION (Approved Ideas Only) ---

@app.post("/api/ideas/{idea_id}/abstract")
def upload_abstract(
    idea_id: int, 
    file_name: str = Query(...), 
    file_path: Optional[str] = Query(None), 
    db: Session = Depends(get_db)
):
    """
    Submits a mock abstract document (PDF/DOCX/TXT) linked 1-to-1 with an Approved Idea.
    Transitions Idea status to 'Under Review' during reviewer evaluation.
    """
    idea = db.query(IdeaModel).filter(IdeaModel.id == idea_id).first()
    if not idea:
        raise HTTPException(status_code=404, detail="Idea not found")
    
    if idea.status != "Approved":
        raise HTTPException(status_code=400, detail="Ideas must be Approved by a reviewer before submitting abstracts.")
    
    # Enforce 1-to-1 mapping - clean up previous submission
    existing = db.query(AbstractModel).filter(AbstractModel.idea_id == idea_id).first()
    if existing:
        db.delete(existing)
        db.commit()

    # Create directories and mock payload on local storage
    uploads_dir = "/app/db/uploads"
    if not os.path.exists(uploads_dir):
        uploads_dir = "./db/uploads"
    os.makedirs(uploads_dir, exist_ok=True)
    
    resolved_path = file_path or os.path.join(uploads_dir, file_name)
    try:
        with open(resolved_path, "w", encoding="utf-8") as f:
            f.write(f"Abstract file payload for Idea {idea_id} ({idea.title})\nDocument name: {file_name}\nCreated: {datetime.datetime.utcnow().isoformat()}")
    except Exception as e:
        print(f"Directory write warning: {e}")

    abstract_rec = AbstractModel(
        idea_id=idea_id,
        file_name=file_name,
        file_path=resolved_path,
        status="Pending",
        submitted_at=datetime.datetime.utcnow()
    )
    db.add(abstract_rec)
    
    # Transition status to Under Review during Abstract evaluation
    idea.status = "Under Review"
    idea.updated_at = datetime.datetime.utcnow()
    db.commit()
    db.refresh(abstract_rec)

    # Log status history audit log
    history_log = StatusHistoryModel(
        idea_id=idea_id,
        old_status="Approved",
        new_status="Under Review",
        changed_by=idea.owner_id,
        feedback=f"Abstract document '{file_name}' uploaded. Review pending.",
        created_at=datetime.datetime.utcnow()
    )
    db.add(history_log)
    db.commit()

    if idea.reviewer_id:
        reviewer = db.query(UserModel).filter(UserModel.employee_id == idea.reviewer_id).first()
        if reviewer:
            log_in_app_alert(
                idea_id=idea.id,
                idea_title=idea.title,
                owner_email=reviewer.email,
                message=f"An abstract has been uploaded for the idea '{idea.title}' and is pending your evaluation."
            )

    return {
        "status": "success",
        "message": "Abstract document submitted successfully! Reviewer audit queued.",
        "abstract": {
            "id": abstract_rec.id,
            "file_name": abstract_rec.file_name,
            "status": abstract_rec.status,
            "file_path": abstract_rec.file_path
        }
    }

@app.post("/api/ideas/{idea_id}/abstract/review")
def review_abstract(idea_id: int, payload: AbstractReview, db: Session = Depends(get_db)):
    """
    Submits evaluation on a submitted abstract.
    If Approved -> Shuts abstract review and moves Idea status to 'In Progress' for implementation.
    If Rejected -> Resets Idea back to 'Approved' enabling the employee to revise and re-upload abstract.
    """
    idea = db.query(IdeaModel).filter(IdeaModel.id == idea_id).first()
    if not idea:
        raise HTTPException(status_code=404, detail="Idea not found")
    
    abstract_rec = db.query(AbstractModel).filter(AbstractModel.idea_id == idea_id).first()
    if not abstract_rec:
        raise HTTPException(status_code=404, detail="No abstract found for this idea.")
    
    if payload.status not in ["Approved", "Rejected"]:
        raise HTTPException(status_code=400, detail="Invalid review status. Must be 'Approved' or 'Rejected'.")

    abstract_rec.status = payload.status
    abstract_rec.feedback = payload.feedback
    abstract_rec.reviewed_at = datetime.datetime.utcnow()

    old_status = idea.status
    
    if payload.status == "Approved":
        idea.status = "In Progress"
        feedback_msg = f"Abstract approved. Proceeding to implementation! Reviewer feedback: {payload.feedback or 'Good to go!'}"
    else:
        idea.status = "Approved"
        feedback_msg = f"Abstract rejected. Please correct and re-upload. Reviewer feedback: {payload.feedback or 'Needs refinement.'}"
    
    idea.updated_at = datetime.datetime.utcnow()
    db.commit()

    # Log status history entry
    history_log = StatusHistoryModel(
        idea_id=idea_id,
        old_status=old_status,
        new_status=idea.status,
        changed_by=payload.changed_by,
        feedback=feedback_msg,
        created_at=datetime.datetime.utcnow()
    )
    db.add(history_log)
    db.commit()

    # Trigger automatic notification updates for the owner
    owner = db.query(UserModel).filter(UserModel.employee_id == idea.owner_id).first()
    if owner:
        if payload.status == "Approved":
            log_in_app_alert(
                idea_id=idea.id,
                idea_title=idea.title,
                owner_email=owner.email,
                message="Your abstract is approved. Good to go for implementation. All the best!"
            )
        else:
            log_in_app_alert(
                idea_id=idea.id,
                idea_title=idea.title,
                owner_email=owner.email,
                message=f"Your abstract was rejected. Reason: {payload.feedback or 'Needs refinement.'}"
            )

    return {
        "status": "success",
        "message": f"Abstract review complete. Status shifted to {idea.status}.",
        "abstract": {
            "id": abstract_rec.id,
            "file_name": abstract_rec.file_name,
            "status": abstract_rec.status,
            "feedback": abstract_rec.feedback
        }
    }

@app.get("/api/reviewer/{reviewer_id}/dashboard")
def get_reviewer_dashboard(reviewer_id: str, db: Session = Depends(get_db)):
    """
    Returns high-level stats for the reviewer.
    """
    reviewer = db.query(UserModel).filter(UserModel.employee_id == reviewer_id).first()
    if not reviewer:
        return {
            "total_ideas": 0,
            "total_abstracts": 0,
            "reviewed_ideas": 0,
            "reviewed_abstracts": 0,
            "pending_ideas": 0,
            "pending_abstracts": 0
        }
        
    # 1. Total ideas matching the reviewer's domain
    ideas = db.query(IdeaModel).filter(IdeaModel.domain_tag == reviewer.domain).all()
    total_ideas = len(ideas)
    
    # 2. Total abstracts matching the reviewer's domain
    abstracts = db.query(AbstractModel).join(IdeaModel).filter(IdeaModel.domain_tag == reviewer.domain).all()
    total_abstracts = len(abstracts)
    
    # 3. Number of ideas reviewed (anything other than New / Submitted)
    reviewed_ideas = sum(1 for i in ideas if i.status not in ["New / Submitted"])
    
    # 4. Number of abstracts reviewed
    reviewed_abstracts = sum(1 for a in abstracts if a.status in ["Approved", "Rejected"])
    
    # 5. Number of ideas pending review
    pending_ideas = sum(1 for i in ideas if i.status in ["New / Submitted"])
    
    # 6. Number of abstracts pending review
    pending_abstracts = sum(1 for a in abstracts if a.status == "Pending")
    
    return {
        "total_ideas": total_ideas,
        "total_abstracts": total_abstracts,
        "reviewed_ideas": reviewed_ideas,
        "reviewed_abstracts": reviewed_abstracts,
        "pending_ideas": pending_ideas,
        "pending_abstracts": pending_abstracts
    }

# --- ADMIN CONSOLE USER MANAGEMENT ---

@app.get("/api/admin/users")
def get_users_list(db: Session = Depends(get_db)):
    """
    Exposes a list of all registered users in the database for the Admin console.
    """
    users = db.query(UserModel).all()
    return users

@app.put("/api/admin/users/{employee_id}/role")
def update_user_role(employee_id: str, payload: UserUpdateRole, db: Session = Depends(get_db)):
    """
    Allows system administrators to change role assignments and reviewer domain specialties.
    """
    user = db.query(UserModel).filter(UserModel.employee_id == employee_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    
    user.role = payload.role
    if payload.domain:
        user.domain = payload.domain
        
    db.commit()
    db.refresh(user)
    return user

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
