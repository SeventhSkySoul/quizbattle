#!/usr/bin/env python3
"""
QuizBattle Backend API Testing Script
Tests all API endpoints and functionality
"""

import requests
import sys
import time
import json
from datetime import datetime

class QuizBattleAPITester:
    def __init__(self, base_url="https://trivia-duel-hub.preview.emergentagent.com"):
        self.base_url = base_url
        self.api_url = f"{base_url}/api"
        self.tests_run = 0
        self.tests_passed = 0
        self.pin = None
        self.host_player_id = None
        self.regular_player_id = None
        
    def log(self, message):
        print(f"[{datetime.now().strftime('%H:%M:%S')}] {message}")
        
    def run_test(self, name, method, endpoint, expected_status, data=None, params=None):
        """Run a single API test"""
        url = f"{self.api_url}/{endpoint}"
        headers = {'Content-Type': 'application/json'}
        
        self.tests_run += 1
        self.log(f"🔍 Testing {name}...")
        
        try:
            if method == 'GET':
                response = requests.get(url, headers=headers, params=params)
            elif method == 'POST':
                response = requests.post(url, json=data, headers=headers, params=params)
            elif method == 'PUT':
                response = requests.put(url, json=data, headers=headers, params=params)
                
            success = response.status_code == expected_status
            if success:
                self.tests_passed += 1
                self.log(f"✅ Passed - Status: {response.status_code}")
                try:
                    return True, response.json()
                except:
                    return True, {}
            else:
                self.log(f"❌ Failed - Expected {expected_status}, got {response.status_code}")
                try:
                    error_detail = response.json()
                    self.log(f"   Error details: {error_detail}")
                except:
                    self.log(f"   Response text: {response.text[:200]}...")
                return False, {}
                
        except Exception as e:
            self.log(f"❌ Failed - Error: {str(e)}")
            return False, {}
    
    def test_api_root(self):
        """Test API root endpoint"""
        return self.run_test("API Root", "GET", "", 200)
    
    def test_create_game(self):
        """Test game creation"""
        game_data = {
            "host_name": "TestHost",
            "topic": "История России",
            "questions_per_team": 5,
            "difficulty": "medium"
        }
        success, result = self.run_test("Create Game", "POST", "games", 200, data=game_data)
        if success and result:
            self.pin = result.get("pin")
            self.host_player_id = result.get("player_id")
            self.log(f"   Created game with PIN: {self.pin}")
        return success
        
    def test_get_game_state(self):
        """Test getting game state"""
        if not self.pin:
            self.log("❌ Cannot test game state - no PIN available")
            return False
            
        params = {"player_id": self.host_player_id} if self.host_player_id else None
        success, result = self.run_test("Get Game State", "GET", f"games/{self.pin}", 200, params=params)
        if success and result:
            self.log(f"   Game status: {result.get('status')}")
            self.log(f"   Questions ready: {result.get('questions_ready', False)}")
            self.log(f"   Players count: {len(result.get('players', []))}")
        return success
        
    def test_join_game(self):
        """Test joining a game"""
        if not self.pin:
            self.log("❌ Cannot test join game - no PIN available")
            return False
            
        join_data = {
            "player_name": "TestPlayer2",
            "preferred_team": "B"
        }
        success, result = self.run_test("Join Game", "POST", f"games/{self.pin}/join", 200, data=join_data)
        if success and result:
            self.regular_player_id = result.get("player_id")
            self.log(f"   Player joined team: {result.get('team')}")
        return success
        
    def test_change_team(self):
        """Test changing player team"""
        if not self.pin or not self.regular_player_id:
            self.log("❌ Cannot test team change - missing PIN or player ID")
            return False
            
        params = {"player_id": self.regular_player_id, "new_team": "A"}
        return self.run_test("Change Team", "POST", f"games/{self.pin}/team", 200, params=params)[0]
        
    def test_heartbeat(self):
        """Test player heartbeat"""
        if not self.pin or not self.host_player_id:
            self.log("❌ Cannot test heartbeat - missing PIN or player ID")
            return False
            
        heartbeat_data = {"player_id": self.host_player_id}
        return self.run_test("Player Heartbeat", "POST", f"games/{self.pin}/heartbeat", 200, data=heartbeat_data)[0]
        
    def test_wait_for_questions(self):
        """Wait for AI questions to be generated"""
        if not self.pin:
            self.log("❌ Cannot wait for questions - no PIN available")
            return False
            
        self.log("⏳ Waiting for AI to generate questions...")
        for i in range(30):  # Wait up to 30 seconds
            success, result = self.run_test(f"Check Questions Ready (attempt {i+1})", "GET", f"games/{self.pin}", 200)
            if success and result.get("questions_ready"):
                self.log(f"✅ Questions ready! ({result.get('questions_count', 0)} questions)")
                return True
            time.sleep(1)
            
        self.log("❌ Questions not ready after 30 seconds")
        return False
        
    def test_start_game(self):
        """Test starting the game"""
        if not self.pin or not self.host_player_id:
            self.log("❌ Cannot test start game - missing PIN or player ID")
            return False
            
        params = {"player_id": self.host_player_id}
        return self.run_test("Start Game", "POST", f"games/{self.pin}/start", 200, params=params)[0]
        
    def test_submit_answer(self):
        """Test submitting an answer"""
        if not self.pin or not self.host_player_id:
            self.log("❌ Cannot test answer submission - missing PIN or player ID")
            return False
            
        # First get current game state to see the question
        success, game_state = self.run_test("Get Game for Answer", "GET", f"games/{self.pin}", 200)
        if not success or not game_state.get("current_question"):
            self.log("❌ No current question available")
            return False
            
        # Submit answer (index 0)
        answer_data = {
            "player_id": self.host_player_id,
            "answer_index": 0
        }
        success, result = self.run_test("Submit Answer", "POST", f"games/{self.pin}/answer", 200, data=answer_data)
        if success:
            self.log(f"   Answer correct: {result.get('is_correct')}")
            self.log(f"   Points earned: {result.get('points')}")
        return success
        
    def test_auto_advance(self):
        """Test auto advance functionality"""
        if not self.pin:
            self.log("❌ Cannot test auto advance - no PIN available")
            return False
            
        success, result = self.run_test("Auto Advance", "POST", f"games/{self.pin}/auto_advance", 200)
        if success:
            self.log(f"   Advanced: {result.get('advanced', False)}")
        return success
        
    def test_next_question(self):
        """Test manual next question (host only)"""
        if not self.pin or not self.host_player_id:
            self.log("❌ Cannot test next question - missing PIN or player ID")
            return False
            
        params = {"player_id": self.host_player_id}
        return self.run_test("Next Question (Host)", "POST", f"games/{self.pin}/next", 200, params=params)[0]
        
    def test_get_stats(self):
        """Test getting game statistics"""
        if not self.pin:
            self.log("❌ Cannot test stats - no PIN available")
            return False
            
        success, result = self.run_test("Get Stats", "GET", f"games/{self.pin}/stats", 200)
        if success and result:
            self.log(f"   Winner: {result.get('winner', 'Unknown')}")
            self.log(f"   Duration: {result.get('duration_seconds', 0)} seconds")
        return success
        
    def test_invalid_pin(self):
        """Test behavior with invalid PIN"""
        return self.run_test("Invalid PIN", "GET", "games/INVALID", 404)[0]
        
    def test_join_nonexistent_game(self):
        """Test joining non-existent game"""
        join_data = {"player_name": "TestPlayer"}
        return self.run_test("Join Non-existent Game", "POST", "games/NOPE99/join", 404, data=join_data)[0]

def run_comprehensive_test():
    """Run full backend test suite"""
    print("🚀 Starting QuizBattle Backend API Testing")
    print("=" * 50)
    
    tester = QuizBattleAPITester()
    
    # Phase 1: Basic API tests
    print("\n📋 Phase 1: Basic API Tests")
    tester.test_api_root()
    tester.test_invalid_pin()
    tester.test_join_nonexistent_game()
    
    # Phase 2: Game lifecycle tests
    print("\n🎮 Phase 2: Game Lifecycle Tests")
    if not tester.test_create_game():
        print("❌ Game creation failed - stopping tests")
        return tester
        
    tester.test_get_game_state()
    tester.test_join_game()
    tester.test_change_team()
    tester.test_heartbeat()
    
    # Phase 3: AI and gameplay tests
    print("\n🤖 Phase 3: AI and Gameplay Tests")
    if not tester.test_wait_for_questions():
        print("⚠️ Questions not ready, but continuing tests...")
    
    if tester.test_start_game():
        time.sleep(2)  # Let the game settle
        tester.test_submit_answer()
        time.sleep(1)
        tester.test_auto_advance()
        tester.test_next_question()
    
    # Phase 4: Stats and completion
    print("\n📊 Phase 4: Stats Tests")
    tester.test_get_stats()
    
    # Print final results
    print("\n" + "=" * 50)
    print(f"📊 Final Results: {tester.tests_passed}/{tester.tests_run} tests passed")
    
    if tester.tests_passed == tester.tests_run:
        print("🎉 All backend tests passed!")
        return_code = 0
    else:
        print(f"⚠️ {tester.tests_run - tester.tests_passed} tests failed")
        return_code = 1
        
    return tester

if __name__ == "__main__":
    tester = run_comprehensive_test()
    
    # Report critical issues
    if tester.tests_passed < tester.tests_run * 0.7:  # Less than 70% success
        print("\n🚨 CRITICAL: Less than 70% of tests passed!")
        print("Backend may have major issues that need fixing before frontend testing")
        sys.exit(1)
    elif tester.pin is None:
        print("\n🚨 CRITICAL: Game creation failed!")
        print("Cannot proceed with frontend testing without functional game creation")
        sys.exit(1)
    else:
        print(f"\n✅ Backend testing completed with test PIN: {tester.pin}")
        sys.exit(0)