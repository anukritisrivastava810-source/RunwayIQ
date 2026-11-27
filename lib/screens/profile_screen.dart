import 'package:flutter/material.dart';
import '../core/auth/token_storage.dart';
import '../features/auth/data/repositories/auth_repository.dart';
import '../widgets/custom_button.dart';
import 'login_screen.dart';

class ProfileScreen extends StatefulWidget {
  final AuthRepository? authRepository;
  final String? userName;
  final String? userEmail;

  const ProfileScreen({
    super.key,
    this.authRepository,
    this.userName,
    this.userEmail,
  });

  @override
  State<ProfileScreen> createState() => _ProfileScreenState();
}

class _ProfileScreenState extends State<ProfileScreen> {
  String? _userName;
  String? _userEmail;

  @override
  void initState() {
    super.initState();
    _userName = widget.userName;
    _userEmail = widget.userEmail;
    if (_userName == null && _userEmail == null) {
      _loadProfile();
    }
  }

  Future<void> _loadProfile() async {
    final profile = await TokenStorage.getUserProfile();
    if (mounted) {
      setState(() {
        _userName = profile.name;
        _userEmail = profile.email;
      });
    }
  }

  String _resolveDisplayName() {
    if (_userName != null && _userName!.trim().isNotEmpty) {
      return _userName!.trim();
    }
    if (_userEmail != null && _userEmail!.trim().isNotEmpty) {
      final local = _userEmail!.trim().split('@').first;
      if (local.isNotEmpty) return local;
    }
    return 'RunwayIQ User';
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final initials = TokenStorage.deriveInitials(
      name: _userName,
      email: _userEmail,
    );
    final displayName = _resolveDisplayName();
    final displayEmail = (_userEmail != null && _userEmail!.trim().isNotEmpty)
        ? _userEmail!.trim()
        : 'No email available';

    return Scaffold(
      appBar: AppBar(
        title: const Text('Settings'),
      ),
      body: SingleChildScrollView(
        padding: const EdgeInsets.all(24.0),
        child: Column(
          children: [
            CircleAvatar(
              radius: 40,
              backgroundColor: theme.colorScheme.primary.withValues(alpha:0.1),
              child: Text(
                initials,
                style: TextStyle(
                  fontSize: 32,
                  color: theme.colorScheme.primary,
                  fontWeight: FontWeight.bold,
                ),
              ),
            ),
            const SizedBox(height: 16),
            Text(displayName, style: theme.textTheme.headlineMedium),
            Text(displayEmail, style: theme.textTheme.bodyMedium),
            const SizedBox(height: 32),
            
            Card(
              clipBehavior: Clip.antiAlias,
              child: Column(
                children: [
                  _buildListTile(context, Icons.business, 'Company Profile'),
                  const Divider(height: 1),
                  _buildListTile(context, Icons.currency_exchange, 'Currency Preference', subtitle: 'USD (\$)'),
                  const Divider(height: 1),
                  _buildListTile(context, Icons.palette_outlined, 'Theme', subtitle: 'System Default'),
                  const Divider(height: 1),
                  _buildListTile(context, Icons.security, 'Security'),
                ],
              ),
            ),
            
            const SizedBox(height: 32),
            CustomButton(
              text: 'Log Out',
              isOutlined: true,
              icon: Icons.logout,
              onPressed: () async {
                final repo = widget.authRepository ?? AuthRepository();
                await repo.logout();
                if (!context.mounted) return;
                Navigator.of(context).pushAndRemoveUntil(
                  MaterialPageRoute(builder: (_) => const LoginScreen()),
                  (route) => false,
                );
              },
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildListTile(BuildContext context, IconData icon, String title, {String? subtitle}) {
    return ListTile(
      leading: Icon(icon, color: Theme.of(context).colorScheme.primary),
      title: Text(title),
      subtitle: subtitle != null ? Text(subtitle) : null,
      trailing: const Icon(Icons.arrow_forward_ios, size: 16),
      onTap: () {},
    );
  }
}
