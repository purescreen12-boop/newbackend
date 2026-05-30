<?php
// creator-login-check.php
// Call this in your login verification endpoint to check if creator account is active

function verifyCreatorStatus($email, $conn) {
    try {
        $query = "SELECT is_active FROM creators WHERE email = ?";
        $stmt = $conn->prepare($query);
        
        if (!$stmt) {
            throw new Exception('Database error: ' . $conn->error);
        }

        $stmt->bind_param('s', $email);
        $stmt->execute();
        $result = $stmt->get_result();

        if ($result->num_rows === 0) {
            return ['success' => false, 'message' => 'Creator not found'];
        }

        $row = $result->fetch_assoc();
        $stmt->close();

        if (!$row['is_active']) {
            return [
                'success' => false, 
                'message' => 'Your account has been disabled. Please contact support.'
            ];
        }

        return ['success' => true];

    } catch (Exception $e) {
        return ['success' => false, 'message' => $e->getMessage()];
    }
}

// USAGE: Add this to your login endpoint AFTER password verification
/*
Example in your login.php:

if (password_verify($inputPassword, $user['password'])) {
    // Check if creator account is active
    $statusCheck = verifyCreatorStatus($email, $conn);
    
    if (!$statusCheck['success']) {
        http_response_code(403);
        echo json_encode(['error' => $statusCheck['message']]);
        exit;
    }
    
    // Account is active, proceed with login
    $_SESSION['userId'] = $user['id'];
    echo json_encode(['success' => true]);
} else {
    echo json_encode(['error' => 'Invalid credentials']);
}
*/
?>
