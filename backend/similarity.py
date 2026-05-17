import re
import math
from typing import List, Dict, Tuple, Any

class TextSimilarityEngine:
    # Comprehensive stopwords list suited for corporate & IT project descriptions
    STOPWORDS = {
        "a", "about", "above", "after", "again", "against", "all", "am", "an", "and", "any", "are", "arent", "as", "at",
        "be", "because", "been", "before", "being", "below", "between", "both", "but", "by", "cant", "cannot", "could",
        "couldnt", "did", "didnt", "do", "does", "doesnt", "doing", "dont", "down", "during", "each", "few", "for",
        "from", "further", "had", "hadnt", "has", "hasnt", "have", "havent", "having", "he", "hed", "hell", "hes",
        "her", "here", "heres", "hers", "herself", "him", "himself", "his", "how", "hows", "i", "id", "ill", "im",
        "ive", "if", "in", "into", "is", "isnt", "it", "its", "itself", "lets", "me", "more", "most", "mustnt", "my",
        "myself", "no", "nor", "not", "of", "off", "on", "once", "only", "or", "other", "ought", "our", "ours",
        "ourselves", "out", "over", "own", "same", "shant", "she", "shed", "shell", "shes", "should", "shouldnt", "so",
        "some", "such", "than", "that", "thats", "the", "their", "theirs", "them", "themselves", "then", "there",
        "theres", "these", "they", "theyd", "theyll", "theyre", "theyve", "this", "those", "through", "to", "too",
        "under", "until", "up", "very", "was", "wasnt", "we", "wed", "well", "were", "weve", "werent", "what",
        "whats", "when", "whens", "where", "wheres", "which", "while", "who", "whos", "whom", "why", "whys", "with",
        "wont", "would", "wouldnt", "you", "youd", "youll", "youre", "youve", "your", "yours", "yourself", "yourselves"
    }

    @classmethod
    def preprocess(cls, text: str) -> List[str]:
        """
        Tokenizes text, strips punctuation, lowercases, filters stopwords,
        and applies a light-weight stemming suffix-stripper for maximum match rate.
        """
        if not text:
            return []
        
        # Lowercase and clean special characters
        text = text.lower()
        text = re.sub(r'[^a-z0-9\s-]', '', text)
        
        raw_tokens = text.split()
        processed_tokens = []
        
        for token in raw_tokens:
            # Skip short words and stopwords
            if len(token) <= 2 or token in cls.STOPWORDS:
                continue
            
            # Simple Porter-like suffix rules to group words like "automating", "automated", "automation"
            # Strip common suffixes so terms like "approving" and "approval" collapse to a common stem "approv"
            if token.endswith("ation"):
                token = token[:-5] + "ate"
            elif token.endswith("ing") and len(token) > 5:
                token = token[:-3]
            elif token.endswith("ed") and len(token) > 4:
                token = token[:-2]
            elif token.endswith("ment") and len(token) > 6:
                token = token[:-4]
            elif token.endswith("al") and len(token) > 5:
                token = token[:-2]
            elif token.endswith("s") and not token.endswith("ss") and len(token) > 3:
                token = token[:-1]
                
            processed_tokens.append(token)
            
        return processed_tokens

    @classmethod
    def calculate_tfidf_vectors(cls, docs: List[str]) -> Tuple[List[Dict[str, float]], List[str]]:
        """
        Computes TF-IDF vectors for a set of document strings.
        Returns a tuple: (list of tf-idf dicts, list of unique terms)
        """
        all_doc_tokens = [cls.preprocess(doc) for doc in docs]
        num_docs = len(docs)
        
        # Calculate document frequency (DF) for each term
        df: Dict[str, int] = {}
        for tokens in all_doc_tokens:
            unique_tokens = set(tokens)
            for token in unique_tokens:
                df[token] = df.get(token, 0) + 1
                
        # Calculate IDF for each term: idf = ln( (1 + N) / (1 + df) ) + 1
        idf: Dict[str, float] = {}
        for term, freq in df.items():
            idf[term] = math.log((1.0 + num_docs) / (1.0 + freq)) + 1.0
            
        # Calculate TF-IDF for each document
        tfidf_vectors: List[Dict[str, float]] = []
        for tokens in all_doc_tokens:
            if not tokens:
                tfidf_vectors.append({})
                continue
                
            # Term Frequency (TF) = count of term in doc / total tokens in doc
            doc_len = len(tokens)
            tf: Dict[str, float] = {}
            for token in tokens:
                tf[token] = tf.get(token, 0.0) + 1.0
                
            vector: Dict[str, float] = {}
            for term, count in tf.items():
                vector[term] = (count / doc_len) * idf[term]
                
            tfidf_vectors.append(vector)
            
        return tfidf_vectors, list(df.keys())

    @classmethod
    def compute_cosine_similarity(cls, vec1: Dict[str, float], vec2: Dict[str, float]) -> float:
        """
        Calculates cosine similarity between two sparse vector dictionaries.
        """
        if not vec1 or not vec2:
            return 0.0
            
        dot_product = 0.0
        for term, val1 in vec1.items():
            if term in vec2:
                dot_product += val1 * vec2[term]
                
        mag1 = math.sqrt(sum(v ** 2 for v in vec1.values()))
        mag2 = math.sqrt(sum(v ** 2 for v in vec2.values()))
        
        if mag1 == 0.0 or mag2 == 0.0:
            return 0.0
            
        return dot_product / (mag1 * mag2)

    @classmethod
    def check_duplicates_in_corpus(cls, new_idea_text: str, existing_ideas: List[Dict[str, Any]], threshold: float = 0.75) -> List[Dict[str, Any]]:
        """
        Compares a new idea text against a list of existing ideas.
        Returns a list of matches that equal or exceed the similarity threshold, sorted by descending score.
        Each existing idea should have keys: 'id', 'title', 'abstract', 'description', 'owner_id', 'status'.
        """
        if not existing_ideas:
            return []
            
        # Build document corpus. Combined text of title, abstract, and description for deep contextual comparison
        corpus = []
        for idea in existing_ideas:
            # Combine content with weights: title given twice to emphasize title matching
            combined = f"{idea.get('title', '')} {idea.get('title', '')} {idea.get('abstract', '')} {idea.get('description', '')}"
            corpus.append(combined)
            
        # Add new idea to corpus to calculate IDF across the entire dataset fairly
        new_combined = f"{new_idea_text}"
        corpus.append(new_combined)
        
        # Calculate TF-IDF vectors
        vectors, _ = cls.calculate_tfidf_vectors(corpus)
        
        new_vector = vectors[-1] # The vector of our new idea
        existing_vectors = vectors[:-1] # Vectors for previous ideas
        
        matches = []
        for i, ext_vec in enumerate(existing_vectors):
            score = cls.compute_cosine_similarity(new_vector, ext_vec)
            if score >= threshold:
                idea_data = existing_ideas[i]
                matches.append({
                    "id": idea_data["id"],
                    "title": idea_data["title"],
                    "abstract": idea_data["abstract"],
                    "owner_id": idea_data["owner_id"],
                    "status": idea_data["status"],
                    "score": round(score, 4)
                })
                
        # Sort by similarity score descending
        matches.sort(key=lambda x: x["score"], reverse=True)
        return matches
