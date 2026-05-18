import re
from typing import Dict, Any, List
from sqlalchemy.orm import Session
from .database import IdeaModel, UserModel
from .similarity import TextSimilarityEngine

class ChatBotAssistant:
    STATUS_MAP = {
        "new": "New / Submitted",
        "submitted": "New / Submitted",
        "under review": "Under Review",
        "review": "Under Review",
        "approved": "Approved",
        "rejected": "Rejected",
        "in progress": "In Progress",
        "completed": "Completed",
        "done": "Completed",
        "on hold": "On Hold",
        "stalled": "In Progress", # We will search for in-progress or check staleness
        "duplicate": "Duplicate",
        "incorrect": "Incorrect Categorization",
        "incorrect categorization": "Incorrect Categorization"
    }

    @classmethod
    def get_status_from_query(cls, query: str) -> str:
        """Helper to check if a specific status is mentioned in the query."""
        query_lower = query.lower()
        for key, status_val in cls.STATUS_MAP.items():
            # Match whole word or exact substring
            if re.search(r'\b' + re.escape(key) + r'\b', query_lower):
                return status_val
        return None

    @classmethod
    def process_query(cls, db: Session, query: str) -> Dict[str, Any]:
        """
        Main entry point. Analyzes the query, runs SQL or TF-IDF matching, 
        and formats an expressive plain English response.
        """
        query_clean = query.strip().lower()
        if not query_clean:
            return {
                "response": "I didn't catch that! Feel free to ask me about submitted ideas, search for specific topics, or ask for statistics.",
                "intent": "help"
            }

        # 1. Intent Detection: Stats / Count Aggregate
        # Matches: "how many", "count", "statistics", "summary stats"
        if any(x in query_clean for x in ["how many", "count", "statistics", "stats", "summary"]):
            target_status = cls.get_status_from_query(query_clean)
            
            if target_status:
                count = db.query(IdeaModel).filter(IdeaModel.status == target_status).count()
                return {
                    "response": f"There is currently **{count}** idea{'s' if count != 1 else ''} in the **{target_status}** status.",
                    "intent": "status_count",
                    "status": target_status,
                    "count": count
                }
            else:
                # Give total count + breakdown of all statuses
                total = db.query(IdeaModel).count()
                ideas = db.query(IdeaModel).all()
                breakdown = {}
                for status_name in set(cls.STATUS_MAP.values()):
                    breakdown[status_name] = 0
                for idea in ideas:
                    breakdown[idea.status] = breakdown.get(idea.status, 0) + 1
                    
                md_breakdown = "\n".join([f"- **{status}**: {cnt} idea(s)" for status, cnt in breakdown.items() if cnt > 0])
                response = f"In total, there are **{total}** ideas submitted in the system. Here is the status breakdown:\n\n{md_breakdown}"
                return {
                    "response": response,
                    "intent": "global_stats",
                    "total": total,
                    "breakdown": breakdown
                }

        # 2. Intent Detection: List by Status
        # Matches: "show me", "list", "ideas in", "find ideas that are"
        if any(x in query_clean for x in ["show", "list", "display", "get ideas", "what are the ideas"]):
            target_status = cls.get_status_from_query(query_clean)
            if target_status:
                ideas = db.query(IdeaModel).filter(IdeaModel.status == target_status).all()
                if not ideas:
                    return {
                        "response": f"I couldn't find any ideas currently in the **{target_status}** stage.",
                        "intent": "status_list",
                        "status": target_status,
                        "count": 0
                    }
                
                md_list = []
                for i, idea in enumerate(ideas, 1):
                    md_list.append(f"{i}. **{idea.title}** (ID: {idea.id}) - Owner: `{idea.owner_id}`")
                
                response = f"Here are the ideas currently in **{target_status}**:\n\n" + "\n".join(md_list)
                return {
                    "response": response,
                    "intent": "status_list",
                    "status": target_status,
                    "count": len(ideas)
                }

        # 3. Intent Detection: Search / Similarity check
        # If user asks: "is there an idea about...", "search for...", "does anyone have an idea for..."
        # Or if it doesn't match stats/list, we fallback to a smart semantic search of the corpus!
        search_terms = ["about", "regarding", "for", "on", "search", "find", "is there", "do we have", "anyone working on"]
        search_text = query
        
        # Try to strip out introductory search phrases to isolate the core concept keywords
        for term in search_terms:
            pattern = r'\b' + re.escape(term) + r'\b.*'
            if re.search(pattern, query_clean):
                # Isolate everything after the search trigger
                idx = query_clean.find(term) + len(term)
                search_text = query[idx:].strip()
                break

        # Remove leading/trailing punctuation from the isolated text
        search_text = re.sub(r'^[\s\?:,;.-]+|[\s\?:,;.-]+$', '', search_text).strip()
        
        if len(search_text) < 4:
            # If the search text is too short, default to general help
            return {
                "response": "Hello! I am your Innovation Assistant. Here are some examples of what you can ask me:\n\n"
                            "- *\"Is there an idea about automating client onboarding?\"* (Searches similar concepts)\n"
                            "- *\"Show me all ideas in progress\"* (Lists active ideas)\n"
                            "- *\"How many ideas are approved?\"* (Status statistics)\n"
                            "- *\"Give me summary statistics\"* (Global dashboard breakdown)",
                "intent": "help"
            }

        # Run semantic search against the database
        db_ideas = db.query(IdeaModel).all()
        if not db_ideas:
            return {
                "response": f"I searched for *\"{search_text}\"*, but there are no ideas stored in the system yet. Be the first to submit one!",
                "intent": "search",
                "query": search_text,
                "results_count": 0
            }

        # Convert database ideas to dictionaries for our similarity engine
        corpus_ideas = []
        for idea in db_ideas:
            corpus_ideas.append({
                "id": idea.id,
                "title": idea.title,
                "abstract": idea.abstract,
                "description": idea.description,
                "owner_id": idea.owner_id,
                "status": idea.status
            })

        # Calculate similarity (use a lower threshold like 0.25 to show relevant search matches rather than absolute duplicates)
        matches = TextSimilarityEngine.check_duplicates_in_corpus(
            new_idea_text=search_text,
            existing_ideas=corpus_ideas,
            threshold=0.20
        )

        if not matches:
            return {
                "response": f"I couldn't find any ideas closely matching *\"{search_text}\"* (low similarity score). You might have discovered a brand new innovation area! Feel free to submit it via the submission form.",
                "intent": "search",
                "query": search_text,
                "results_count": 0
            }

        # Format matches beautifully
        md_results = []
        # Return top 3 matches
        for match in matches[:3]:
            pct = int(match["score"] * 100)
            md_results.append(
                f"- **{match['title']}** (ID: {match['id']}) - Status: *{match['status']}*\n"
                f"  - Owner: `{match['owner_id']}`\n"
                f"  - Abstract: *{match['abstract']}*\n"
                f"  - Match Confidence: `{pct}%`"
            )

        response = f"I found the following idea(s) matching your query *\"{search_text}\"*:\n\n" + "\n\n".join(md_results)
        
        # Suggest collaboration advice if high-match exists
        if matches[0]["score"] >= 0.70:
            best = matches[0]
            response += f"\n\n> [!NOTE]\n> **Tip:** The idea *\"{best['title']}\"* matches with high confidence ({int(best['score']*100)}%). Rather than creating a duplicate, consider requesting to **collaborate** with the owner (`{best['owner_id']}`)!"

        return {
            "response": response,
            "intent": "search",
            "query": search_text,
            "results_count": len(matches),
            "top_match_id": matches[0]["id"]
        }
