from pydantic_settings import BaseSettings
from pydantic import Field


class Settings(BaseSettings):
    agent_engine_port: int = Field(default=8001, alias="AGENT_ENGINE_PORT")
    agent_engine_secret: str = Field(alias="AGENT_ENGINE_SECRET")
    orchestrator_url: str = Field(default="http://localhost:3001", alias="ORCHESTRATOR_URL")
    ollama_base_url: str = Field(default="http://localhost:11434", alias="OLLAMA_BASE_URL")
    openrouter_api_key: str = Field(default="", alias="OPENROUTER_API_KEY")
    chroma_path: str = Field(default="./data/chroma", alias="CHROMA_PATH")
    database_path: str = Field(default="./data/flowtide.db", alias="DATABASE_PATH")
    embedding_model: str = Field(default="nomic-embed-text", alias="EMBEDDING_MODEL")
    idle_flush_minutes: int = Field(default=5, alias="IDLE_FLUSH_MINUTES")
    vector_ttl_days: int = Field(default=90, alias="VECTOR_TTL_DAYS")
    serpapi_key: str = Field(default="", alias="SERPAPI_KEY")
    github_token: str = Field(default="", alias="GITHUB_TOKEN")

    class Config:
        env_file = ".env"
        extra = "ignore"


settings = Settings()
