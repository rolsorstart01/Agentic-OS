"""Developer Agent — file system, terminal, GitHub access."""
from agents.base import BaseAgent
from pathlib import Path

SYSTEM_PROMPT = (Path(__file__).parent.parent / "prompts" / "developer_system.txt").read_text()


class DeveloperAgent(BaseAgent):
    def __init__(self, ollama_base_url: str):
        super().__init__(agent_type="developer", ollama_base_url=ollama_base_url)
        self.system_prompt = SYSTEM_PROMPT
