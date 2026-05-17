import os
import datetime
from sqlalchemy import create_engine, Column, Integer, String, Text, DateTime, ForeignKey, Boolean
from sqlalchemy.ext.declarative import declarative_base
from sqlalchemy.orm import sessionmaker, relationship

# Database URL selection - default to local SQLite if not provided
DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./innovation.db")

# For SQLite, we need connect_args={"check_same_thread": False}
if DATABASE_URL.startswith("sqlite"):
    engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False})
else:
    engine = create_engine(DATABASE_URL)

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()

class UserModel(Base):
    __tablename__ = "users"

    employee_id = Column(String, primary_key=True, index=True)
    email = Column(String, unique=True, index=True, nullable=False)
    name = Column(String, nullable=False)
    role = Column(String, default="regular")  # "regular", "reviewer", "admin"
    domain = Column(String, default="DevOps")  # "DevOps", "Pega", "Data Science", "Cloud"
    is_first_login = Column(Boolean, default=True)

    ideas = relationship("IdeaModel", back_populates="owner", foreign_keys="[IdeaModel.owner_id]")
    reviews = relationship("IdeaModel", back_populates="reviewer", foreign_keys="[IdeaModel.reviewer_id]")
    status_changes = relationship("StatusHistoryModel", back_populates="changer", foreign_keys="[StatusHistoryModel.changed_by]")
    comments = relationship("CommentModel", back_populates="author", foreign_keys="[CommentModel.author_id]")


class IdeaModel(Base):
    __tablename__ = "ideas"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    title = Column(String, index=True, nullable=False)
    abstract = Column(Text, nullable=False)  # This will act as the idea summary/abstract text
    description = Column(Text, nullable=False)
    status = Column(String, default="New / Submitted")  # "New / Submitted", "Under Review", "Approved", "Rejected", "In Progress", "Completed", "On Hold", "Duplicate"
    category = Column(String, default="Process Improvement")
    contribution_type = Column(String, default="Individual")  # "Individual", "Team"
    team_name = Column(String, nullable=True)
    domain_tag = Column(String, default="DevOps")  # "DevOps", "Pega", "Data Science", "Cloud"
    owner_id = Column(String, ForeignKey("users.employee_id"), nullable=False)
    reviewer_id = Column(String, ForeignKey("users.employee_id"), nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.datetime.utcnow, onupdate=datetime.datetime.utcnow)

    owner = relationship("UserModel", back_populates="ideas", foreign_keys=[owner_id])
    reviewer = relationship("UserModel", back_populates="reviews", foreign_keys=[reviewer_id])
    history = relationship("StatusHistoryModel", back_populates="idea", cascade="all, delete-orphan")
    comments = relationship("CommentModel", back_populates="idea", cascade="all, delete-orphan")
    abstract_relation = relationship("AbstractModel", back_populates="idea", uselist=False, cascade="all, delete-orphan")


class AbstractModel(Base):
    __tablename__ = "abstracts"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    idea_id = Column(Integer, ForeignKey("ideas.id"), unique=True, nullable=False)
    file_name = Column(String, nullable=False)
    file_path = Column(String, nullable=False)
    status = Column(String, default="Pending")  # "Pending", "Approved", "Rejected"
    feedback = Column(Text, nullable=True)
    submitted_at = Column(DateTime, default=datetime.datetime.utcnow)
    reviewed_at = Column(DateTime, nullable=True)

    idea = relationship("IdeaModel", back_populates="abstract_relation")


class StatusHistoryModel(Base):
    __tablename__ = "status_history"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    idea_id = Column(Integer, ForeignKey("ideas.id"), nullable=False)
    old_status = Column(String, nullable=False)
    new_status = Column(String, nullable=False)
    changed_by = Column(String, ForeignKey("users.employee_id"), nullable=False)
    feedback = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    idea = relationship("IdeaModel", back_populates="history")
    changer = relationship("UserModel", back_populates="status_changes", foreign_keys=[changed_by])


class CommentModel(Base):
    __tablename__ = "comments"

    id = Column(Integer, primary_key=True, index=True, autoincrement=True)
    idea_id = Column(Integer, ForeignKey("ideas.id"), nullable=False)
    author_id = Column(String, ForeignKey("users.employee_id"), nullable=False)
    content = Column(Text, nullable=False)
    created_at = Column(DateTime, default=datetime.datetime.utcnow)

    idea = relationship("IdeaModel", back_populates="comments")
    author = relationship("UserModel", back_populates="comments", foreign_keys=[author_id])


# Database initialization helper
def init_db():
    Base.metadata.create_all(bind=engine)

# DB dependency for FastAPI routes
def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
