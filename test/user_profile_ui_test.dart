import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:runway_iq/core/auth/token_storage.dart';
import 'package:runway_iq/screens/main_layout.dart';
import 'package:runway_iq/screens/profile_screen.dart';
import 'package:runway_iq/theme/app_theme.dart';

String _jwtWithClaims(Map<String, dynamic> claims) {
  final header = base64Url
      .encode(utf8.encode(jsonEncode({'alg': 'HS256', 'typ': 'JWT'})))
      .replaceAll('=', '');
  final payload = base64Url
      .encode(utf8.encode(jsonEncode({
        'exp': DateTime.now()
                .toUtc()
                .add(const Duration(hours: 2))
                .millisecondsSinceEpoch ~/
            1000,
        ...claims,
      })))
      .replaceAll('=', '');
  return '$header.$payload.sig';
}

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues({});
  });

  group('TokenStorage User Initials & Profile Metadata', () {
    test('derives 1-2 uppercase initials across all fallback cases', () {
      expect(
        TokenStorage.deriveInitials(name: 'Anukriti Srivastava'),
        'AS',
      );
      expect(
        TokenStorage.deriveInitials(name: '  Ada   Augusta  King '),
        'AK',
      );
      expect(
        TokenStorage.deriveInitials(name: 'Founder'),
        'F',
      );
      expect(
        TokenStorage.deriveInitials(name: '  ', email: 'alice@acme.com'),
        'A',
      );
      expect(
        TokenStorage.deriveInitials(name: null, email: 'bob@acme.com'),
        'B',
      );
      expect(
        TokenStorage.deriveInitials(name: null, email: null),
        'U',
      );
    });

    test('retrieves stored profile and falls back to JWT claims', () async {
      await TokenStorage.saveUserProfile(
        firstName: 'Anukriti',
        lastName: 'Srivastava',
        email: 'anukriti@runwayiq.com',
      );
      final stored = await TokenStorage.getUserProfile();
      expect(stored.name, 'Anukriti Srivastava');
      expect(stored.email, 'anukriti@runwayiq.com');
      expect(await TokenStorage.getUserInitials(), 'AS');

      await TokenStorage.clearSession();
      expect(await TokenStorage.getUserInitials(), 'U');

      // Fallback from JWT payload when no explicit profile keys were saved
      final jwt = _jwtWithClaims({
        'firstName': 'Grace',
        'lastName': 'Hopper',
        'email': 'grace@quantum.io',
      });
      await TokenStorage.saveSession(jwt, 'comp-1');
      final fromJwt = await TokenStorage.getUserProfile();
      expect(fromJwt.name, 'Grace Hopper');
      expect(fromJwt.email, 'grace@quantum.io');
      expect(await TokenStorage.getUserInitials(), 'GH');
    });
  });

  group('MainLayout & ProfileScreen Dynamic User Display', () {
    testWidgets('MainLayout displays dynamic user initials from active session',
        (WidgetTester tester) async {
      await TokenStorage.saveUserProfile(
        firstName: 'Anukriti',
        lastName: 'Srivastava',
        email: 'anukriti@runwayiq.com',
      );

      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.lightTheme,
          home: const MainLayout(
            screens: [
              Center(child: Text('Tab 0')),
              Center(child: Text('Tab 1')),
              Center(child: Text('Tab 2')),
              Center(child: Text('Tab 3')),
              Center(child: Text('Tab 4')),
            ],
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('AS'), findsOneWidget);
      expect(find.text('F'), findsNothing);
    });

    testWidgets('MainLayout falls back to email initial when name is absent',
        (WidgetTester tester) async {
      await TokenStorage.saveUserProfile(email: 'grace@quantum.io');

      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.lightTheme,
          home: const MainLayout(
            screens: [
              Center(child: Text('Tab 0')),
              Center(child: Text('Tab 1')),
              Center(child: Text('Tab 2')),
              Center(child: Text('Tab 3')),
              Center(child: Text('Tab 4')),
            ],
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('G'), findsOneWidget);
    });

    testWidgets('ProfileScreen displays authenticated user initials, name, and email',
        (WidgetTester tester) async {
      await TokenStorage.saveUserProfile(
        firstName: 'Anukriti',
        lastName: 'Srivastava',
        email: 'anukriti@runwayiq.com',
      );

      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.lightTheme,
          home: const ProfileScreen(),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('AS'), findsOneWidget);
      expect(find.text('Anukriti Srivastava'), findsOneWidget);
      expect(find.text('anukriti@runwayiq.com'), findsOneWidget);
      expect(find.text('Acme Corp Founder'), findsNothing);
      expect(find.text('founder@acmecorp.com'), findsNothing);
    });

    testWidgets('ProfileScreen falls back to email local part when name is absent',
        (WidgetTester tester) async {
      await TokenStorage.saveUserProfile(email: 'alice@acme.com');

      await tester.pumpWidget(
        MaterialApp(
          theme: AppTheme.lightTheme,
          home: const ProfileScreen(),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('A'), findsOneWidget);
      expect(find.text('alice'), findsOneWidget);
      expect(find.text('alice@acme.com'), findsOneWidget);
    });
  });
}
